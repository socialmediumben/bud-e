$code = @'
using System;
using System.Runtime.InteropServices;

namespace AudioControl {
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
        int GetMute(out bool pbMute);
        int GetVolumeStepInfo(out uint pnStep, out uint pnStepCount);
        int VolumeStepUp(Guid pguidEventContext);
        int VolumeStepDown(Guid pguidEventContext);
        int QueryHardwareSupport(out uint pdwHardwareSupportMask);
        int GetVolumeRange(out float pflVolumeMindB, out float pflVolumeMaxdB, out float pflVolumeIncrementdB);
    }

    [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDevice {
        int Activate(ref Guid id, int clsCtx, IntPtr activationParams, out IAudioEndpointVolume interfacePointer);
    }

    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IMMDeviceEnumerator {
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    public class MMDeviceEnumeratorComObject { }

    public class Audio {
        public static IAudioEndpointVolume GetVolume() {
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumeratorComObject());
            IMMDevice dev;
            enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
            Guid IID_IAudioEndpointVolume = typeof(IAudioEndpointVolume).GUID;
            IAudioEndpointVolume epv;
            dev.Activate(ref IID_IAudioEndpointVolume, 1, IntPtr.Zero, out epv);
            return epv;
        }

        public static float GetMasterVolume() {
            var epv = GetVolume();
            float v;
            epv.GetMasterVolumeLevelScalar(out v);
            return v;
        }

        public static void SetMasterVolume(float val) {
            var epv = GetVolume();
            epv.SetMasterVolumeLevelScalar(val, Guid.Empty);
        }

        public static void VolumeStepUp() {
            var epv = GetVolume();
            epv.VolumeStepUp(Guid.Empty);
        }

        public static void VolumeStepDown() {
            var epv = GetVolume();
            epv.VolumeStepDown(Guid.Empty);
        }

        public static void ToggleMute() {
            var epv = GetVolume();
            bool mute;
            epv.GetMute(out mute);
            epv.SetMute(!mute, Guid.Empty);
        }
    }
}
'@

Add-Type -TypeDefinition $code
$vol = [AudioControl.Audio]::GetMasterVolume()
Write-Host "Current master volume via Core Audio API: $vol"
