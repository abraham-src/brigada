// La app de escritorio de Brigada: arranca el servidor local (sin consola), abre su propia ventana y, al
// cerrarla, apaga todo. Usa Edge en modo app porque trae el dictado por voz. Se compila con instalar.cmd.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

static class Brigada
{
    const string Url = "http://127.0.0.1:8790/";

    static bool Listo()
    {
        try
        {
            var r = (HttpWebRequest)WebRequest.Create(Url);
            r.Timeout = 800;
            using (r.GetResponse()) return true;
        }
        catch { return false; }
    }

    static string Edge()
    {
        foreach (var v in new[] { "ProgramFiles(x86)", "ProgramFiles", "LocalAppData" })
        {
            var ruta = Path.Combine(Environment.GetEnvironmentVariable(v) ?? "", @"Microsoft\Edge\Application\msedge.exe");
            if (File.Exists(ruta)) return ruta;
        }
        return null;
    }

    [STAThread]
    static void Main(string[] args)
    {
        bool primera;
        using (new Mutex(true, "BrigadaEscritorio", out primera))
        {
            if (!primera) return;
            var carpeta = AppDomain.CurrentDomain.BaseDirectory;
            var edge = Edge();
            if (edge == null) { MessageBox.Show("Brigada necesita Microsoft Edge.", "Brigada"); return; }
            Process servidor = null;
            try
            {
                if (!Listo())
                {
                    servidor = Process.Start(new ProcessStartInfo("node", "local/servidor.js " + string.Join(" ", args))
                    {
                        WorkingDirectory = carpeta, UseShellExecute = false, CreateNoWindow = true
                    });
                    for (int i = 0; i < 40 && !Listo(); i++)
                    {
                        if (servidor.HasExited) throw new Exception("El servidor se cerró al arrancar.");
                        Thread.Sleep(250);
                    }
                }
                var perfil = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Brigada");
                var ventana = Process.Start(new ProcessStartInfo(edge,
                    "--app=" + Url + " --user-data-dir=\"" + perfil + "\" --window-size=1280,800 --no-first-run --no-default-browser-check")
                { UseShellExecute = false });
                ventana.WaitForExit();
            }
            catch (Exception e)
            {
                MessageBox.Show("No pude abrir Brigada. Revisa que Node.js esté instalado.\n\n" + e.Message, "Brigada");
            }
            finally
            {
                if (servidor != null && !servidor.HasExited) servidor.Kill();
            }
        }
    }
}
