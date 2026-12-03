using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
using System.Text;
using System.Threading;

namespace BudECamBridge
{
    // Minimal DirectShow COM Interop (Zero External Dependencies)
    [ComImport, Guid("29840822-5B84-11D0-BD3B-00A0C911CE86"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICreateDevEnum
    {
        [PreserveSig]
        int CreateClassEnumerator([In] ref Guid pType, [Out] out IEnumMoniker ppEnumMoniker, [In] int dwFlags);
    }

    [ComImport, Guid("55272A00-42CB-11CE-8135-00AA004BB851"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyBag
    {
        [PreserveSig]
        int Read([In, MarshalAs(UnmanagedType.LPWStr)] string pszPropName, [Out, MarshalAs(UnmanagedType.Struct)] out object pVar, [In] IntPtr pErrorLog);
        [PreserveSig]
        int Write([In, MarshalAs(UnmanagedType.LPWStr)] string pszPropName, [In, MarshalAs(UnmanagedType.Struct)] ref object pVar);
    }

    [ComImport, Guid("56a868a9-0ad4-11ce-b03a-0020af0ba770"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IGraphBuilder
    {
        [PreserveSig] int AddFilter([In] IBaseFilter pFilter, [In, MarshalAs(UnmanagedType.LPWStr)] string pName);
        [PreserveSig] int RemoveFilter([In] IBaseFilter pFilter);
        [PreserveSig] int EnumFilters([Out] out IntPtr ppEnum);
        [PreserveSig] int FindFilterByName([In, MarshalAs(UnmanagedType.LPWStr)] string pName, [Out] out IBaseFilter ppFilter);
        [PreserveSig] int ConnectDirect([In] IntPtr ppinOut, [In] IntPtr ppinIn, [In] IntPtr pmt);
        [PreserveSig] int Reconnect([In] IntPtr ppin);
        [PreserveSig] int Disconnect([In] IntPtr ppin);
        [PreserveSig] int SetDefaultSyncSource();
        [PreserveSig] int Connect([In] IntPtr ppinOut, [In] IntPtr ppinIn);
        [PreserveSig] int Render([In] IntPtr ppinOut);
        [PreserveSig] int RenderFile([In, MarshalAs(UnmanagedType.LPWStr)] string lpcwstrFile, [In, MarshalAs(UnmanagedType.LPWStr)] string lpcwstrPlayList);
        [PreserveSig] int AddSourceFilter([In, MarshalAs(UnmanagedType.LPWStr)] string lpcwstrFileName, [In, MarshalAs(UnmanagedType.LPWStr)] string lpcwstrFilterName, [Out] out IBaseFilter ppFilter);
        [PreserveSig] int SetLogFile(IntPtr hFile);
        [PreserveSig] int Abort();
        [PreserveSig] int ShouldOperationContinue();
    }

    [ComImport, Guid("93E5A4E0-2D50-11d2-ABFA-00A0C9C6E38D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ICaptureGraphBuilder2
    {
        [PreserveSig] int SetFiltergraph([In] IGraphBuilder pfg);
        [PreserveSig] int GetFiltergraph([Out] out IGraphBuilder ppfg);
        [PreserveSig] int SetOutputFileName([In] ref Guid pType, [In, MarshalAs(UnmanagedType.LPWStr)] string lpstrFile, [Out] out IBaseFilter ppbf, [Out] out IntPtr ppSink);
        [PreserveSig] int FindInterface([In] IntPtr pCategory, [In] IntPtr pType, [In] IBaseFilter pbf, [In] ref Guid riid, [Out, MarshalAs(UnmanagedType.IUnknown)] out object ppint);
        [PreserveSig] int RenderStream([In] IntPtr PinCategory, [In] IntPtr MediaType, [In, MarshalAs(UnmanagedType.IUnknown)] object pSource, [In] IBaseFilter pfCompressor, [In] IBaseFilter pfRenderer);
    }

    [ComImport, Guid("56a86895-0ad4-11ce-b03a-0020af0ba770"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IBaseFilter { }

    [ComImport, Guid("56a868b1-0ad4-11ce-b03a-0020af0ba770"), InterfaceType(ComInterfaceType.InterfaceIsDual)]
    interface IMediaControl
    {
        [PreserveSig] int Run();
        [PreserveSig] int Pause();
        [PreserveSig] int Stop();
        [PreserveSig] int GetState([In] int msTimeout, [Out] out int pfs);
    }

    [StructLayout(LayoutKind.Sequential)]
    class AMMediaType
    {
        public Guid majorType;
        public Guid subType;
        [MarshalAs(UnmanagedType.Bool)] public bool fixedSizeSamples;
        [MarshalAs(UnmanagedType.Bool)] public bool temporalCompression;
        public int sampleSize;
        public Guid formatType;
        public IntPtr unkPtr;
        public int formatSize;
        public IntPtr formatPtr;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct VideoInfoHeader
    {
        public int SrcLeft, SrcTop, SrcRight, SrcBottom;
        public int TrgLeft, TrgTop, TrgRight, TrgBottom;
        public int BitRate, BitErrorRate;
        public long AvgTimePerFrame;
        public int biSize, biWidth, biHeight;
        public short biPlanes, biBitCount;
        public int biCompression, biSizeImage, biXPelsPerMeter, biYPelsPerMeter, biClrUsed, biClrImportant;
    }

    [ComImport, Guid("0579154A-2B53-4994-B0D0-E773148EFF85"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISampleGrabberCB
    {
        [PreserveSig] int SampleCB(double SampleTime, IntPtr pSample);
        [PreserveSig] int BufferCB(double SampleTime, IntPtr pBuffer, int BufferLen);
    }

    [ComImport, Guid("6B652FFF-11FE-4fce-92AD-0266B5D7C78F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ISampleGrabber
    {
        [PreserveSig] int SetOneShot([In, MarshalAs(UnmanagedType.Bool)] bool OneShot);
        [PreserveSig] int SetMediaType([In, MarshalAs(UnmanagedType.LPStruct)] AMMediaType pmt);
        [PreserveSig] int GetConnectedMediaType([Out, MarshalAs(UnmanagedType.LPStruct)] AMMediaType pmt);
        [PreserveSig] int SetBufferSamples([In, MarshalAs(UnmanagedType.Bool)] bool BufferThem);
        [PreserveSig] int GetCurrentBuffer(ref int pBufferSize, IntPtr pBuffer);
        [PreserveSig] int GetCurrentSample(out IntPtr ppSample);
        [PreserveSig] int SetCallback(ISampleGrabberCB pCallback, int WhichMethodToCallback);
    }

    class CameraCapture : ISampleGrabberCB, IDisposable
    {
        static readonly Guid CLSID_SystemDeviceEnum = new Guid("62BE5D10-60EB-11d0-BD3B-00A0C911CE86");
        static readonly Guid CLSID_VideoInputDeviceCategory = new Guid("860BB310-5D01-11d0-BD3B-00A0C911CE86");
        static readonly Guid CLSID_FilterGraph = new Guid("e436ebb3-524f-11ce-9f53-0020af0ba770");
        static readonly Guid CLSID_CaptureGraphBuilder2 = new Guid("BF87B6E1-8C27-11d0-B3F0-00AA003761C5");
        static readonly Guid CLSID_SampleGrabber = new Guid("C1F400A0-3F08-11d3-9F0B-006008039E37");
        static readonly Guid CLSID_NullRenderer = new Guid("C1F400A4-3F08-11d3-9F0B-006008039E37");
        static readonly Guid MEDIATYPE_Video = new Guid("73646976-0000-0010-8000-00AA00389B71");
        static readonly Guid MEDIASUBTYPE_RGB24 = new Guid("e436eb7d-524f-11ce-9f53-0020af0ba770");
        static readonly Guid FORMAT_VideoInfo = new Guid("05589f80-c356-11ce-bf01-00aa0055595a");

        private IGraphBuilder _graph;
        private ICaptureGraphBuilder2 _capture;
        private IMediaControl _mediaCtrl;
        private ISampleGrabber _grabber;
        private IBaseFilter _camFilter;
        private IBaseFilter _grabFilter;
        private IBaseFilter _nullFilter;

        public int Width { get; private set; }
        public int Height { get; private set; }
        public int DeviceIndex { get; private set; }
        public string DeviceName { get; private set; }
        public DateTime LastAccessUtc { get; set; }

        private readonly object _frameLock = new object();
        private byte[] _latestJpeg;
        private readonly ImageCodecInfo _jpegEncoder;
        private readonly EncoderParameters _jpegParams;
        private long _lastEncodeTicks;

        public CameraCapture()
        {
            _jpegEncoder = GetJpegCodec();
            _jpegParams = new EncoderParameters(1);
            _jpegParams.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 82L);
            LastAccessUtc = DateTime.UtcNow;
        }

        private static ImageCodecInfo GetJpegCodec()
        {
            foreach (var c in ImageCodecInfo.GetImageEncoders())
                if (c.FormatID == ImageFormat.Jpeg.Guid) return c;
            return null;
        }

        public static List<string> ListDevices()
        {
            var list = new List<string>();
            ICreateDevEnum devEnum = null;
            IEnumMoniker enumMon = null;
            try
            {
                devEnum = (ICreateDevEnum)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_SystemDeviceEnum));
                Guid cat = CLSID_VideoInputDeviceCategory;
                if (devEnum.CreateClassEnumerator(ref cat, out enumMon, 0) != 0 || enumMon == null) return list;

                IMoniker[] mon = new IMoniker[1];
                while (enumMon.Next(1, mon, IntPtr.Zero) == 0)
                {
                    object bagObj;
                    Guid bagGuid = typeof(IPropertyBag).GUID;
                    mon[0].BindToStorage(null, null, ref bagGuid, out bagObj);
                    var bag = (IPropertyBag)bagObj;
                    object val;
                    string name = "Camera " + (list.Count + 1);
                    if (bag.Read("FriendlyName", out val, IntPtr.Zero) == 0 && val != null)
                        name = val.ToString();
                    list.Add(name);
                    Marshal.ReleaseComObject(bag);
                    Marshal.ReleaseComObject(mon[0]);
                }
            }
            catch { }
            finally
            {
                if (enumMon != null) Marshal.ReleaseComObject(enumMon);
                if (devEnum != null) Marshal.ReleaseComObject(devEnum);
            }
            return list;
        }

        public bool Start(int deviceIndex)
        {
            DeviceIndex = deviceIndex;
            ICreateDevEnum devEnum = null;
            IEnumMoniker enumMon = null;
            try
            {
                devEnum = (ICreateDevEnum)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_SystemDeviceEnum));
                Guid cat = CLSID_VideoInputDeviceCategory;
                if (devEnum.CreateClassEnumerator(ref cat, out enumMon, 0) != 0 || enumMon == null) return false;

                IMoniker targetMon = null;
                IMoniker[] mon = new IMoniker[1];
                int idx = 0;
                while (enumMon.Next(1, mon, IntPtr.Zero) == 0)
                {
                    if (idx == deviceIndex)
                    {
                        targetMon = mon[0];
                        object bagObj;
                        Guid bagGuid = typeof(IPropertyBag).GUID;
                        targetMon.BindToStorage(null, null, ref bagGuid, out bagObj);
                        var bag = (IPropertyBag)bagObj;
                        object val;
                        DeviceName = (bag.Read("FriendlyName", out val, IntPtr.Zero) == 0 && val != null) ? val.ToString() : ("Camera " + idx);
                        Marshal.ReleaseComObject(bag);
                        break;
                    }
                    Marshal.ReleaseComObject(mon[0]);
                    idx++;
                }
                if (targetMon == null) return false;

                Guid filterGuid = typeof(IBaseFilter).GUID;
                object camObj;
                targetMon.BindToObject(null, null, ref filterGuid, out camObj);
                _camFilter = (IBaseFilter)camObj;
                Marshal.ReleaseComObject(targetMon);

                _graph = (IGraphBuilder)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_FilterGraph));
                _capture = (ICaptureGraphBuilder2)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_CaptureGraphBuilder2));
                _capture.SetFiltergraph(_graph);

                _grabber = (ISampleGrabber)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_SampleGrabber));
                _grabFilter = (IBaseFilter)_grabber;
                _nullFilter = (IBaseFilter)Activator.CreateInstance(Type.GetTypeFromCLSID(CLSID_NullRenderer));

                var mt = new AMMediaType
                {
                    majorType = MEDIATYPE_Video,
                    subType = MEDIASUBTYPE_RGB24,
                    formatType = FORMAT_VideoInfo
                };
                _grabber.SetMediaType(mt);
                _grabber.SetBufferSamples(false);
                _grabber.SetOneShot(false);
                _grabber.SetCallback(this, 1);

                _graph.AddFilter(_camFilter, "VideoCapture");
                _graph.AddFilter(_grabFilter, "SampleGrabber");
                _graph.AddFilter(_nullFilter, "NullRenderer");

                IntPtr pVideo = Marshal.AllocCoTaskMem(Marshal.SizeOf(typeof(Guid)));
                Marshal.StructureToPtr(MEDIATYPE_Video, pVideo, false);
                int hr = _capture.RenderStream(IntPtr.Zero, pVideo, _camFilter, _grabFilter, _nullFilter);
                Marshal.FreeCoTaskMem(pVideo);
                if (hr < 0) return false;

                var connMt = new AMMediaType();
                if (_grabber.GetConnectedMediaType(connMt) == 0 && connMt.formatPtr != IntPtr.Zero)
                {
                    var vih = (VideoInfoHeader)Marshal.PtrToStructure(connMt.formatPtr, typeof(VideoInfoHeader));
                    Width = vih.biWidth;
                    Height = Math.Abs(vih.biHeight);
                    Marshal.FreeCoTaskMem(connMt.formatPtr);
                }

                _mediaCtrl = (IMediaControl)_graph;
                _mediaCtrl.Run();
                LastAccessUtc = DateTime.UtcNow;
                return Width > 0 && Height > 0;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[CAM-BRIDGE] Start error: " + ex.Message);
                Dispose();
                return false;
            }
            finally
            {
                if (enumMon != null) Marshal.ReleaseComObject(enumMon);
                if (devEnum != null) Marshal.ReleaseComObject(devEnum);
            }
        }

        public int SampleCB(double SampleTime, IntPtr pSample) { return 0; }

        public int BufferCB(double SampleTime, IntPtr pBuffer, int BufferLen)
        {
            if (Width <= 0 || Height <= 0 || BufferLen <= 0) return 0;
            // Throttle JPEG encoding to ~20 FPS max to keep CPU super low
            long now = DateTime.UtcNow.Ticks;
            if (now - _lastEncodeTicks < 450000) return 0;
            _lastEncodeTicks = now;

            try
            {
                int stride = ((Width * 3 + 3) & ~3);
                if (BufferLen < stride * Height) return 0;

                using (var bmp = new Bitmap(Width, Height, stride, PixelFormat.Format24bppRgb, pBuffer))
                {
                    // DirectShow RGB24 is bottom-up
                    bmp.RotateFlip(RotateFlipType.RotateNoneFlipY);
                    using (var ms = new MemoryStream())
                    {
                        if (_jpegEncoder != null)
                            bmp.Save(ms, _jpegEncoder, _jpegParams);
                        else
                            bmp.Save(ms, ImageFormat.Jpeg);
                        byte[] jpg = ms.ToArray();
                        lock (_frameLock)
                        {
                            _latestJpeg = jpg;
                        }
                    }
                }
            }
            catch { }
            return 0;
        }

        public byte[] GetLatestJpeg(int waitMs = 2000)
        {
            LastAccessUtc = DateTime.UtcNow;
            var deadline = DateTime.UtcNow.AddMilliseconds(waitMs);
            while (DateTime.UtcNow < deadline)
            {
                lock (_frameLock)
                {
                    if (_latestJpeg != null) return _latestJpeg;
                }
                Thread.Sleep(25);
            }
            return null;
        }

        public void Dispose()
        {
            try { if (_mediaCtrl != null) _mediaCtrl.Stop(); } catch { }
            try { if (_grabber != null) _grabber.SetCallback(null, 0); } catch { }
            if (_nullFilter != null) { try { Marshal.ReleaseComObject(_nullFilter); } catch { } _nullFilter = null; }
            if (_grabFilter != null) { try { Marshal.ReleaseComObject(_grabFilter); } catch { } _grabFilter = null; }
            if (_camFilter != null) { try { Marshal.ReleaseComObject(_camFilter); } catch { } _camFilter = null; }
            if (_capture != null) { try { Marshal.ReleaseComObject(_capture); } catch { } _capture = null; }
            if (_graph != null) { try { Marshal.ReleaseComObject(_graph); } catch { } _graph = null; }
            _mediaCtrl = null;
            _grabber = null;
        }
    }

    class Program
    {
        private static readonly object _camLock = new object();
        private static CameraCapture _activeCam;

        static CameraCapture EnsureCamera(int idx)
        {
            lock (_camLock)
            {
                if (_activeCam != null && _activeCam.DeviceIndex == idx)
                {
                    _activeCam.LastAccessUtc = DateTime.UtcNow;
                    return _activeCam;
                }
                if (_activeCam != null)
                {
                    _activeCam.Dispose();
                    _activeCam = null;
                }
                var cam = new CameraCapture();
                if (cam.Start(idx))
                {
                    _activeCam = cam;
                    return _activeCam;
                }
                cam.Dispose();
                return null;
            }
        }

        static void ReleaseCamera()
        {
            lock (_camLock)
            {
                if (_activeCam != null)
                {
                    _activeCam.Dispose();
                    _activeCam = null;
                }
            }
        }

        static string EscapeJson(string s)
        {
            return (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"");
        }

        [STAThread]
        static void Main(string[] args)
        {
            int port = 8089;
            if (args.Length > 0) int.TryParse(args[0], out port);

            // Idle auto-release thread so camera LED turns off when Desk Cam isn't active
            var idleThread = new Thread(() =>
            {
                while (true)
                {
                    Thread.Sleep(5000);
                    lock (_camLock)
                    {
                        if (_activeCam != null && (DateTime.UtcNow - _activeCam.LastAccessUtc).TotalSeconds > 30)
                        {
                            Console.WriteLine("[CAM-BRIDGE] Idle timeout — releasing camera");
                            _activeCam.Dispose();
                            _activeCam = null;
                        }
                    }
                }
            }) { IsBackground = true };
            idleThread.Start();

            var listener = new HttpListener();
            listener.Prefixes.Add("http://127.0.0.1:" + port + "/");
            listener.Start();
            Console.WriteLine("[CAM-BRIDGE] Listening on http://127.0.0.1:" + port + "/");

            while (true)
            {
                var ctx = listener.GetContext();
                ThreadPool.QueueUserWorkItem(_ => HandleRequest(ctx));
            }
        }

        static void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                var req = ctx.Request;
                var resp = ctx.Response;
                resp.AddHeader("Access-Control-Allow-Origin", "*");
                resp.AddHeader("Cache-Control", "no-store, no-cache, must-revalidate");
                string path = req.Url.AbsolutePath.ToLowerInvariant();

                if (path == "/devices")
                {
                    var devs = CameraCapture.ListDevices();
                    var sb = new StringBuilder();
                    sb.Append("{\"status\":\"ok\",\"devices\":[");
                    for (int i = 0; i < devs.Count; i++)
                    {
                        if (i > 0) sb.Append(",");
                        sb.Append("{\"index\":").Append(i).Append(",\"name\":\"").Append(EscapeJson(devs[i])).Append("\"}");
                    }
                    sb.Append("]}");
                    byte[] data = Encoding.UTF8.GetBytes(sb.ToString());
                    resp.ContentType = "application/json";
                    resp.ContentLength64 = data.Length;
                    resp.OutputStream.Write(data, 0, data.Length);
                    resp.Close();
                    return;
                }

                if (path == "/stop")
                {
                    ReleaseCamera();
                    byte[] data = Encoding.UTF8.GetBytes("{\"status\":\"ok\"}");
                    resp.ContentType = "application/json";
                    resp.ContentLength64 = data.Length;
                    resp.OutputStream.Write(data, 0, data.Length);
                    resp.Close();
                    return;
                }

                if (path == "/frame")
                {
                    int idx = 0;
                    string idxStr = req.QueryString["idx"];
                    if (!string.IsNullOrEmpty(idxStr)) int.TryParse(idxStr, out idx);
                    var cam = EnsureCamera(idx);
                    if (cam == null)
                    {
                        resp.StatusCode = 503;
                        byte[] err = Encoding.UTF8.GetBytes("{\"status\":\"error\",\"error\":\"Camera unavailable\"}");
                        resp.ContentType = "application/json";
                        resp.OutputStream.Write(err, 0, err.Length);
                        resp.Close();
                        return;
                    }
                    byte[] jpg = cam.GetLatestJpeg(2500);
                    if (jpg == null)
                    {
                        resp.StatusCode = 504;
                        resp.Close();
                        return;
                    }
                    resp.ContentType = "image/jpeg";
                    resp.AddHeader("X-Cam-Width", cam.Width.ToString());
                    resp.AddHeader("X-Cam-Height", cam.Height.ToString());
                    resp.AddHeader("X-Cam-Name", cam.DeviceName ?? "Camera");
                    resp.ContentLength64 = jpg.Length;
                    resp.OutputStream.Write(jpg, 0, jpg.Length);
                    resp.Close();
                    return;
                }

                resp.StatusCode = 404;
                resp.Close();
            }
            catch
            {
                try { ctx.Response.Close(); } catch { }
            }
        }
    }
}
