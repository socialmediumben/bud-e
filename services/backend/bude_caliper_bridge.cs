using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace BudeCaliperBridge
{
    public class CaliperReading
    {
        public long Id;
        public string Raw;
        public long Ts;
    }

    internal static class NativeMethods
    {
        public const int WH_KEYBOARD_LL = 13;
        public const int WM_KEYDOWN = 0x0100;
        public const int WM_KEYUP = 0x0101;
        public const int WM_SYSKEYDOWN = 0x0104;
        public const int WM_SYSKEYUP = 0x0105;

        public const int VK_BACK = 0x08;
        public const int VK_TAB = 0x09;
        public const int VK_RETURN = 0x0D;
        public const int VK_SHIFT = 0x10;
        public const int VK_CONTROL = 0x11;
        public const int VK_MENU = 0x12; // Alt
        public const int VK_ESCAPE = 0x1B;
        public const int VK_LWIN = 0x5B;
        public const int VK_RWIN = 0x5C;
        public const int VK_NUMPAD0 = 0x60;
        public const int VK_NUMPAD9 = 0x69;
        public const int VK_ADD = 0x6B;
        public const int VK_SUBTRACT = 0x6D;
        public const int VK_DECIMAL = 0x6E;
        public const int VK_OEM_MINUS = 0xBD;
        public const int VK_OEM_PERIOD = 0xBE;

        public delegate IntPtr LowLevelKeyboardProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        public struct KBDLLHOOKSTRUCT
        {
            public uint vkCode;
            public uint scanCode;
            public uint flags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr SetWindowsHookEx(int idHook, LowLevelKeyboardProc lpfn, IntPtr hMod, uint dwThreadId);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        public static extern bool UnhookWindowsHookEx(IntPtr hhk);

        [DllImport("user32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("user32.dll")]
        public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        public static extern IntPtr GetThreadDesktop(uint dwThreadId);

        [DllImport("kernel32.dll")]
        public static extern uint GetCurrentThreadId();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetUserObjectInformationA(IntPtr hObj, int nIndex, byte[] pvInfo, uint nLength, out uint lpnLengthNeeded);

        public static string GetCurrentDesktopName()
        {
            try
            {
                IntPtr h = GetThreadDesktop(GetCurrentThreadId());
                byte[] buf = new byte[256];
                uint needed = 0;
                if (GetUserObjectInformationA(h, 2, buf, (uint)buf.Length, out needed) && needed > 0)
                {
                    int len = (int)Math.Min(buf.Length, needed);
                    if (len > 0 && buf[len - 1] == 0) len--;
                    return Encoding.ASCII.GetString(buf, 0, len);
                }
            }
            catch { }
            return "Unknown";
        }
    }

    public class BridgeForm : Form
    {
        private readonly object _lock = new object();
        private IntPtr _hookId = IntPtr.Zero;
        private NativeMethods.LowLevelKeyboardProc _hookProc;
        private bool _armed = false;
        private bool _cancelRequested = false;
        private DateTime _lastHeartbeatUtc = DateTime.UtcNow;
        private readonly StringBuilder _buffer = new StringBuilder();
        private DateTime _lastCharUtc = DateTime.MinValue;
        private readonly List<double> _charIntervalsMs = new List<double>();
        private readonly HashSet<uint> _swallowedVks = new HashSet<uint>();
        private readonly List<CaliperReading> _readings = new List<CaliperReading>();
        private long _nextReadingId = 1;

        private System.Windows.Forms.Timer _watchdogTimer;
        private HttpListener _listener;
        private Thread _httpThread;
        private volatile bool _running = true;
        private readonly int _port;
        private string _desktopName = "Unknown";

        public BridgeForm(int port)
        {
            _port = port;
            _desktopName = NativeMethods.GetCurrentDesktopName();
            this.ShowInTaskbar = false;
            this.WindowState = FormWindowState.Minimized;
            this.FormBorderStyle = FormBorderStyle.None;
            this.Opacity = 0;
            this.Width = 1;
            this.Height = 1;

            _hookProc = HookCallback;

            _watchdogTimer = new System.Windows.Forms.Timer();
            _watchdogTimer.Interval = 250;
            _watchdogTimer.Tick += OnWatchdogTick;
            _watchdogTimer.Start();

            this.Load += (s, e) =>
            {
                this.Visible = false;
                StartHttpServer();
            };

            this.FormClosing += (s, e) =>
            {
                _running = false;
                DisarmInternal();
                try { if (_listener != null) _listener.Stop(); } catch { }
            };
        }

        private void OnWatchdogTick(object sender, EventArgs e)
        {
            lock (_lock)
            {
                if (!_armed) return;

                // Auto-disarm safety timeout (15s without HUD heartbeat)
                if ((DateTime.UtcNow - _lastHeartbeatUtc).TotalSeconds > 15.0)
                {
                    DisarmInternal();
                    return;
                }

                // Rapid HID burst fallback: if a caliper sends digits without trailing Enter,
                // commit automatically after 450ms of silence when keystrokes arrived at HID speed.
                if (_buffer.Length >= 3 && _charIntervalsMs.Count >= 2 && _lastCharUtc != DateTime.MinValue)
                {
                    double idleMs = (DateTime.UtcNow - _lastCharUtc).TotalMilliseconds;
                    if (idleMs >= 450.0)
                    {
                        double sum = 0;
                        double maxDt = 0;
                        for (int i = 0; i < _charIntervalsMs.Count; i++)
                        {
                            sum += _charIntervalsMs[i];
                            if (_charIntervalsMs[i] > maxDt) maxDt = _charIntervalsMs[i];
                        }
                        double avgDt = sum / _charIntervalsMs.Count;
                        if (avgDt < 90.0 && maxDt < 180.0)
                        {
                            CommitBufferLocked();
                        }
                    }
                }
            }
        }

        private void ArmOnUiThread()
        {
            if (this.InvokeRequired)
            {
                this.Invoke((MethodInvoker)ArmOnUiThread);
                return;
            }
            lock (_lock)
            {
                _lastHeartbeatUtc = DateTime.UtcNow;
                _cancelRequested = false;
                _buffer.Clear();
                _charIntervalsMs.Clear();
                _swallowedVks.Clear();
                _lastCharUtc = DateTime.MinValue;

                if (_hookId == IntPtr.Zero)
                {
                    using (Process curProc = Process.GetCurrentProcess())
                    using (ProcessModule curMod = curProc.MainModule)
                    {
                        IntPtr hMod = NativeMethods.GetModuleHandle(curMod != null ? curMod.ModuleName : null);
                        _hookId = NativeMethods.SetWindowsHookEx(NativeMethods.WH_KEYBOARD_LL, _hookProc, hMod, 0);
                    }
                }
                _armed = (_hookId != IntPtr.Zero);
            }
        }

        private void DisarmOnUiThread()
        {
            if (this.InvokeRequired)
            {
                this.Invoke((MethodInvoker)DisarmOnUiThread);
                return;
            }
            lock (_lock)
            {
                DisarmInternal();
            }
        }

        private void DisarmInternal()
        {
            _armed = false;
            _buffer.Clear();
            _charIntervalsMs.Clear();
            _swallowedVks.Clear();
            _lastCharUtc = DateTime.MinValue;
            if (_hookId != IntPtr.Zero)
            {
                NativeMethods.UnhookWindowsHookEx(_hookId);
                _hookId = IntPtr.Zero;
            }
        }

        private void CommitBufferLocked()
        {
            string raw = _buffer.ToString().Trim();
            _buffer.Clear();
            _charIntervalsMs.Clear();
            _lastCharUtc = DateTime.MinValue;
            if (string.IsNullOrEmpty(raw)) return;

            var reading = new CaliperReading
            {
                Id = _nextReadingId++,
                Raw = raw,
                Ts = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()
            };
            _readings.Add(reading);
            if (_readings.Count > 100)
            {
                _readings.RemoveRange(0, _readings.Count - 100);
            }
        }

        private static bool IsModifierHeld()
        {
            bool shift = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_SHIFT) & 0x8000) != 0;
            bool ctrl = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_CONTROL) & 0x8000) != 0;
            bool alt = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_MENU) & 0x8000) != 0;
            bool lwin = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_LWIN) & 0x8000) != 0;
            bool rwin = (NativeMethods.GetAsyncKeyState(NativeMethods.VK_RWIN) & 0x8000) != 0;
            return shift || ctrl || alt || lwin || rwin;
        }

        private static char MapCaliperChar(uint vk)
        {
            if (vk >= 0x30 && vk <= 0x39) return (char)('0' + (vk - 0x30));
            if (vk >= NativeMethods.VK_NUMPAD0 && vk <= NativeMethods.VK_NUMPAD9) return (char)('0' + (vk - NativeMethods.VK_NUMPAD0));
            if (vk == NativeMethods.VK_OEM_PERIOD || vk == NativeMethods.VK_DECIMAL) return '.';
            if (vk == NativeMethods.VK_OEM_MINUS || vk == NativeMethods.VK_SUBTRACT) return '-';
            if (vk == NativeMethods.VK_ADD) return '+';
            return '\0';
        }

        private IntPtr HookCallback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            if (nCode >= 0)
            {
                int msg = wParam.ToInt32();
                bool isDown = (msg == NativeMethods.WM_KEYDOWN || msg == NativeMethods.WM_SYSKEYDOWN);
                bool isUp = (msg == NativeMethods.WM_KEYUP || msg == NativeMethods.WM_SYSKEYUP);

                if (isDown || isUp)
                {
                    var kb = (NativeMethods.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(NativeMethods.KBDLLHOOKSTRUCT));
                    uint vk = kb.vkCode;

                    lock (_lock)
                    {
                        if (!_armed)
                        {
                            return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
                        }

                        // Swallow matching KEYUP for any key we swallowed on KEYDOWN
                        if (isUp)
                        {
                            if (_swallowedVks.Remove(vk))
                            {
                                return (IntPtr)1;
                            }
                            return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
                        }

                        // Escape immediately disarms and notifies HUD
                        if (vk == NativeMethods.VK_ESCAPE)
                        {
                            _cancelRequested = true;
                            DisarmInternal();
                            return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
                        }

                        // Never intercept modified shortcuts (Ctrl/Alt/Shift/Win)
                        if (IsModifierHeld())
                        {
                            return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
                        }

                        char ch = MapCaliperChar(vk);
                        if (ch != '\0')
                        {
                            DateTime now = DateTime.UtcNow;
                            if (_lastCharUtc != DateTime.MinValue)
                            {
                                double dt = (now - _lastCharUtc).TotalMilliseconds;
                                if (dt < 500.0) _charIntervalsMs.Add(dt);
                                else _charIntervalsMs.Clear();
                            }
                            _lastCharUtc = now;

                            if (_buffer.Length < 32)
                            {
                                _buffer.Append(ch);
                            }
                            _swallowedVks.Add(vk);
                            return (IntPtr)1;
                        }

                        if ((vk == NativeMethods.VK_RETURN || vk == NativeMethods.VK_TAB) && _buffer.Length > 0)
                        {
                            CommitBufferLocked();
                            _swallowedVks.Add(vk);
                            return (IntPtr)1;
                        }

                        if (vk == NativeMethods.VK_BACK && _buffer.Length > 0)
                        {
                            _buffer.Remove(_buffer.Length - 1, 1);
                            _swallowedVks.Add(vk);
                            return (IntPtr)1;
                        }
                    }
                }
            }

            return NativeMethods.CallNextHookEx(_hookId, nCode, wParam, lParam);
        }

        private void StartHttpServer()
        {
            _httpThread = new Thread(() =>
            {
                try
                {
                    _listener = new HttpListener();
                    _listener.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", _port));
                    _listener.Start();

                    while (_running && _listener.IsListening)
                    {
                        HttpListenerContext ctx;
                        try
                        {
                            ctx = _listener.GetContext();
                        }
                        catch
                        {
                            break;
                        }
                        HandleRequest(ctx);
                    }
                }
                catch
                {
                    // Port already in use or failed to bind
                }
            });
            _httpThread.IsBackground = true;
            _httpThread.Start();
        }

        private static string EscapeJson(string s)
        {
            if (s == null) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "").Replace("\n", "");
        }

        private void HandleRequest(HttpListenerContext ctx)
        {
            string path = (ctx.Request.Url != null ? ctx.Request.Url.AbsolutePath : "/").ToLowerInvariant();
            string json = "{\"status\":\"ok\"}";

            try
            {
                if (path == "/arm")
                {
                    ArmOnUiThread();
                    lock (_lock)
                    {
                        long latestId = _nextReadingId - 1;
                        json = string.Format(
                            "{{\"status\":\"ok\",\"armed\":{0},\"latest_id\":{1},\"desktop\":\"{2}\"}}",
                            _armed ? "true" : "false",
                            latestId,
                            EscapeJson(_desktopName)
                        );
                    }
                }
                else if (path == "/disarm")
                {
                    DisarmOnUiThread();
                    json = "{\"status\":\"ok\",\"armed\":false}";
                }
                else if (path == "/poll")
                {
                    long since = 0;
                    string sinceParam = ctx.Request.QueryString["since"];
                    if (!string.IsNullOrEmpty(sinceParam)) long.TryParse(sinceParam, out since);

                    bool keepAlive = ctx.Request.QueryString["keepalive"] != "0";

                    lock (_lock)
                    {
                        if (_armed && keepAlive)
                        {
                            _lastHeartbeatUtc = DateTime.UtcNow;
                        }

                        var sb = new StringBuilder();
                        sb.Append("{\"status\":\"ok\",\"armed\":");
                        sb.Append(_armed ? "true" : "false");
                        sb.Append(",\"desktop\":\"");
                        sb.Append(EscapeJson(_desktopName));
                        sb.Append("\",\"cancel_requested\":");
                        sb.Append(_cancelRequested ? "true" : "false");
                        sb.Append(",\"latest_id\":");
                        sb.Append(_nextReadingId - 1);
                        sb.Append(",\"buffer\":\"");
                        sb.Append(EscapeJson(_buffer.ToString()));
                        sb.Append("\",\"readings\":[");

                        bool first = true;
                        for (int i = 0; i < _readings.Count; i++)
                        {
                            if (_readings[i].Id > since)
                            {
                                if (!first) sb.Append(",");
                                first = false;
                                sb.AppendFormat(
                                    "{{\"id\":{0},\"raw\":\"{1}\",\"ts\":{2}}}",
                                    _readings[i].Id,
                                    EscapeJson(_readings[i].Raw),
                                    _readings[i].Ts
                                );
                            }
                        }
                        sb.Append("]}");
                        json = sb.ToString();
                        _cancelRequested = false;
                    }
                }
                else if (path == "/status")
                {
                    lock (_lock)
                    {
                        json = string.Format(
                            "{{\"status\":\"ok\",\"armed\":{0},\"desktop\":\"{1}\",\"latest_id\":{2},\"buffer\":\"{3}\"}}",
                            _armed ? "true" : "false",
                            EscapeJson(_desktopName),
                            _nextReadingId - 1,
                            EscapeJson(_buffer.ToString())
                        );
                    }
                }
                else if (path == "/shutdown")
                {
                    json = "{\"status\":\"ok\",\"shutting_down\":true}";
                    SendJson(ctx, json);
                    this.BeginInvoke((MethodInvoker)(() => this.Close()));
                    return;
                }
                else
                {
                    ctx.Response.StatusCode = 404;
                    json = "{\"status\":\"error\",\"error\":\"not_found\"}";
                }

                SendJson(ctx, json);
            }
            catch (Exception ex)
            {
                try
                {
                    ctx.Response.StatusCode = 500;
                    SendJson(ctx, "{\"status\":\"error\",\"error\":\"" + EscapeJson(ex.Message) + "\"}");
                }
                catch { }
            }
        }

        private static void SendJson(HttpListenerContext ctx, string json)
        {
            byte[] buf = Encoding.UTF8.GetBytes(json);
            ctx.Response.ContentType = "application/json; charset=utf-8";
            ctx.Response.Headers["Access-Control-Allow-Origin"] = "*";
            ctx.Response.ContentLength64 = buf.Length;
            using (Stream output = ctx.Response.OutputStream)
            {
                output.Write(buf, 0, buf.Length);
            }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            int port = 8090;
            if (args != null && args.Length > 0)
            {
                int parsed;
                if (int.TryParse(args[0], out parsed) && parsed > 1024 && parsed < 65535)
                {
                    port = parsed;
                }
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "Local\\BudeCaliperBridge_" + port, out createdNew))
            {
                if (!createdNew) return;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new BridgeForm(port));
            }
        }
    }
}
