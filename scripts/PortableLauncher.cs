using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;

class Launcher {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a,string n);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr h,int c,IntPtr p,uint n);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr j,IntPtr p);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [StructLayout(LayoutKind.Sequential)] struct Basic { public long perProcess, perJob; public uint flags; public UIntPtr min,max; public uint active; public UIntPtr affinity; public uint priority,scheduling; }
  [StructLayout(LayoutKind.Sequential)] struct IO { public ulong r,w,o,rb,wb,ob; }
  [StructLayout(LayoutKind.Sequential)] struct Limits { public Basic basic; public IO io; public UIntPtr process,job,peakProcess,peakJob; }
  static int Main(string[] args) {
    IntPtr job=IntPtr.Zero;
    try {
      Console.OutputEncoding=System.Text.Encoding.UTF8;
      string root=AppDomain.CurrentDomain.BaseDirectory;
      var limits=new Limits();limits.basic.flags=0x2000; // kill all descendants when launcher closes
      job=CreateJobObject(IntPtr.Zero,null);
      int size=Marshal.SizeOf(limits);IntPtr memory=Marshal.AllocHGlobal(size);
      try { Marshal.StructureToPtr(limits,memory,false);if(job==IntPtr.Zero||!SetInformationJobObject(job,9,memory,(uint)size))throw new Exception("无法建立进程隔离，请重启后再试。"); }
      finally { Marshal.FreeHGlobal(memory); }
      string extra=Array.IndexOf(args,"--no-open")>=0?" --no-open":"";
      var info=new ProcessStartInfo(Path.Combine(root,"runtime","node.exe"),"\""+Path.Combine(root,"portable-launcher.mjs")+"\""+extra);
      info.WorkingDirectory=root;info.UseShellExecute=false;
      var child=Process.Start(info);
      if(!AssignProcessToJobObject(job,child.Handle)){ child.Kill();throw new Exception("无法隔离服务进程，请不要从受限沙盒内启动。"); }
      child.WaitForExit();int code=child.ExitCode;
      if(code!=0){Console.WriteLine("启动失败。请检查是否完整解压，查看用户数据中的启动日志。按回车退出。");if(extra=="")Console.ReadLine();}
      return code;
    } catch(Exception e){Console.WriteLine("盲点雷达启动失败："+e.Message);if(Array.IndexOf(args,"--no-open")<0)Console.ReadLine();return 1;}
    finally{if(job!=IntPtr.Zero)CloseHandle(job);}
  }
}
