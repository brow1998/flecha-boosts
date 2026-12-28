# Tira a barra e a moldura da janela flutuante da Crunchyroll, e a arrasta. O servidor.py o mantem aberto
# e manda uma linha por pedido: "limpa LARGURA ALTURA", "arrasta" ou "estica" (em pixels da tela).
Add-Type @'
using System; using System.Threading; using System.Runtime.InteropServices;
public static class Pip {
  delegate bool F(IntPtr h, IntPtr l);
  struct R { public int l, t, r, b; }
  struct P { public int x, y; }
  [DllImport("user32.dll")] static extern bool EnumWindows(F f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] static extern int SetWindowLong(IntPtr h, int i, int v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr z, int x, int y, int w, int a, uint f);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool d);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int a, int b, int c, int d, int e, int f);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref R m);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
  static int cw, ca;

  static IntPtr win;

  // A janela do Flecha que fica sempre por cima e tem por dentro o tamanho que a pagina informou.
  static IntPtr Find() {
    IntPtr hit = IntPtr.Zero;
    EnumWindows((h, l) => {
      if (!IsWindowVisible(h) || (GetWindowLong(h, -20) & 8) == 0) return true;
      R r; GetWindowRect(h, out r);
      int w = r.r - r.l - cw, a = r.b - r.t - ca;
      if (w < 0 || w > 60 || a < 20 || a > 120) return true;
      uint p; GetWindowThreadProcessId(h, out p);
      try { if (!System.Diagnostics.Process.GetProcessById((int)p).MainModule.FileName.Contains("Flecha Browser")) return true; } catch { return true; }
      hit = h; return false;
    }, IntPtr.Zero);
    return hit;
  }
  static void Clip(IntPtr h) {
    R r; GetWindowRect(h, out r);
    int w = r.r - r.l, a = r.b - r.t, side = Math.Max(0, (w - cw) / 2), top = Math.Max(0, a - side - ca);
    SetWindowRgn(h, CreateRoundRectRgn(side, top, w - side + 1, a - side + 1, 16, 16), true);
  }
  public static string Clean(int w, int a) {
    IntPtr h = IntPtr.Zero;
    cw = w; ca = a;
    for (int i = 0; i < 60 && (h = Find()) == IntPtr.Zero; i++) Thread.Sleep(25);
    if (h == IntPtr.Zero) return "nao achei";
    win = h;
    int style = GetWindowLong(h, -16);
    if ((style & 0xC00000) != 0) { SetWindowLong(h, -16, style & ~0xC00000); SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37); }
    var zero = new R(); int one = 1;
    DwmExtendFrameIntoClientArea(h, ref zero);
    DwmSetWindowAttribute(h, 38, ref one, 4);
    DwmSetWindowAttribute(h, 2, ref one, 4);
    Clip(h);
    return "ok";
  }
  public static string Follow(bool resize) {
    IntPtr h = win; if (!IsWindow(h)) return "nao achei";
    R r; P a, p; GetWindowRect(h, out r); GetCursorPos(out a);
    int w = r.r - r.l, t = r.b - r.t, ow = w - cw, ot = t - ca, cw0 = cw;
    for (int i = 0; i < 6000 && (GetAsyncKeyState(1) & 0x8000) != 0; i++) {
      GetCursorPos(out p);
      if (!resize) SetWindowPos(h, IntPtr.Zero, r.l + p.x - a.x, r.t + p.y - a.y, 0, 0, 0x15);
      else {
        int n = Math.Min(1600, Math.Max(280, cw0 + p.x - a.x));
        if (n != cw) { cw = n; ca = n * 9 / 16; SetWindowPos(h, IntPtr.Zero, 0, 0, cw + ow, ca + ot, 0x16); Clip(h); }
      }
      Thread.Sleep(8);
    }
    return "ok";
  }
}
'@
[void][Pip]::SetProcessDpiAwarenessContext([IntPtr](-4))
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $p = $l.Split(' ')
  $r = switch ($p[0]) { 'limpa' { [Pip]::Clean([int]$p[1], [int]$p[2]) } 'arrasta' { [Pip]::Follow($false) } 'estica' { [Pip]::Follow($true) } default { '?' } }
  [Console]::Out.WriteLine($r); [Console]::Out.Flush()
}
