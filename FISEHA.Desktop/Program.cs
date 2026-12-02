using System;
using System.Windows.Forms;

namespace FISEHA.Desktop
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            ApplicationConfiguration.Initialize();
            Application.SetHighDpiMode(HighDpiMode.SystemAware);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            
            try
            {
                Application.Run(new MainForm(args));
            }
            catch (Exception ex)
            {
                MessageBox.Show($"FATAL ERROR in FISEHA Desktop: {ex.Message}\n\n{ex.StackTrace}", 
                    "FISEHA Critical Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
