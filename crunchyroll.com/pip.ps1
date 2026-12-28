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
  [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool d);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int a, int b, int c, int d, int e, int f);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("dwmapi.dll")] static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref R m);
  [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
  static int cw, ca, mw, ma;

  static volatile bool edge;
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
    int w = r.r - r.l, a = r.b - r.t;
    cw = w - mw; ca = a - ma;
    int side = Math.Max(0, (w - cw) / 2), top = Math.Max(0, a - side - ca);
    SetWindowRgn(h, CreateRoundRectRgn(side, top, w - side + 1, a - side + 1, 16, 16), true);
  }
  // Sem a barra de titulo, o Chromium segura o clique nas bordas (nem a pagina recebe) e nao redimensiona:
  // quem percebe o clique ali e este laco.
  public static void Watch() {
    var t = new Thread(() => {
      for (bool was = true, now; ; was = now) {
        Thread.Sleep(10);
        IntPtr h = win; P p; R r;
        now = (GetAsyncKeyState(1) & 0x8000) != 0;
        if (!now || was || h == IntPtr.Zero || !GetCursorPos(out p) || GetAncestor(WindowFromPoint(p), 2) != h || !GetWindowRect(h, out r)) continue;
        int side = (r.r - r.l - cw) / 2, bottom = r.b - side;
        int e = Edge(p.x - r.l - side, p.y - (bottom - ca));
        if (e == 0) continue;
        edge = true;
        try { Follow(e); } finally { edge = false; }
        now = false;
      }
    });
    t.IsBackground = true; t.Start();
  }
  // Lados sob o ponto: 1 esquerda, 2 direita, 4 cima, 8 baixo. Perto de uma quina valem os dois.
  static int Edge(int x, int y) {
    bool l = x < 10, r = x >= cw - 10, c = y < 8, b = y >= ca - 10;
    if (!(l || r || c || b)) return 0;
    if (c || b) { l = x < 24; r = x >= cw - 24; }
    if (l || r) { c = y < 24; b = y >= ca - 24; }
    return (l ? 1 : 0) | (r ? 2 : 0) | (c ? 4 : 0) | (b ? 8 : 0);
  }
  public static string Clean(int w, int a) {
    IntPtr h = win = IntPtr.Zero;
    cw = w; ca = a;
    for (int i = 0; i < 60 && (h = Find()) == IntPtr.Zero; i++) Thread.Sleep(25);
    if (h == IntPtr.Zero) return "nao achei";
    R r; GetWindowRect(h, out r);
    mw = r.r - r.l - w; ma = r.b - r.t - a;
    int style = GetWindowLong(h, -16);
    if ((style & 0xC00000) != 0) { SetWindowLong(h, -16, style & ~0xC00000); SetWindowPos(h, IntPtr.Zero, 0, 0, 0, 0, 0x37); }
    var zero = new R(); int one = 1;
    DwmExtendFrameIntoClientArea(h, ref zero);
    DwmSetWindowAttribute(h, 38, ref one, 4);
    DwmSetWindowAttribute(h, 2, ref one, 4);
    Clip(h);
    win = h;
    return "ok";
  }
  // Pedido da pagina: a borda ja esta sendo puxada, entao nao arrasta junto.
  public static string Ask(int sides) { return edge ? "ok" : Follow(sides); }
  // Segue o mouse ate soltar: 0 arrasta; com lados, redimensiona em 16:9 e o lado oposto fica parado.
  static string Follow(int sides) {
    IntPtr h = win; if (!IsWindow(h)) return "nao achei";
    R r; P a, p; GetWindowRect(h, out r); GetCursorPos(out a);
    int cw0 = cw, last = cw;
    for (int i = 0; i < 6000 && (GetAsyncKeyState(1) & 0x8000) != 0; i++) {
      GetCursorPos(out p);
      int dx = p.x - a.x, dy = p.y - a.y;
      if (sides == 0) SetWindowPos(h, IntPtr.Zero, r.l + dx, r.t + dy, 0, 0, 0x15);
      else {
        int grow = (sides & 3) != 0 ? ((sides & 1) != 0 ? -dx : dx) : ((sides & 4) != 0 ? -dy : dy) * 16 / 9;
        int n = Math.Min(1600, Math.Max(280, cw0 + grow));
        if (n != last) {
          last = n;
          int w = n + mw, t = n * 9 / 16 + ma;
          SetWindowPos(h, IntPtr.Zero, (sides & 1) != 0 ? r.r - w : r.l, (sides & 4) != 0 ? r.b - t : r.t, w, t, 0x14);
          Clip(h);
        }
      }
      Thread.Sleep(8);
    }
    return "ok";
  }
}
'@
[void][Pip]::SetProcessDpiAwarenessContext([IntPtr](-4))
[Pip]::Watch()
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $p = $l.Split(' ')
  $r = switch ($p[0]) { 'limpa' { [Pip]::Clean([int]$p[1], [int]$p[2]) } 'arrasta' { [Pip]::Ask(0) } 'estica' { [Pip]::Ask(10) } default { '?' } }
  [Console]::Out.WriteLine($r); [Console]::Out.Flush()
}
