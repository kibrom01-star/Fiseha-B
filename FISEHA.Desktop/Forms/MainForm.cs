using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using FISEHA.Desktop.Database;
using FISEHA.Desktop.WebBridge;

namespace FISEHA.Desktop
{
    public partial class MainForm : Form
    {
        private Microsoft.Web.WebView2.WinForms.WebView2 webView21 = null!;
        private readonly DatabaseManager _dbManager;
        private readonly BridgeCommandHandler _commandHandler;
        private bool _isClosingConfirmed = false;

        private readonly bool _startedMinimized;
        private bool _maximizeOnFirstRestore;

        public MainForm(string[]? args = null)
        {
            InitializeComponent();

            string[] effectiveArgs = args ?? Environment.GetCommandLineArgs();
            _startedMinimized = Array.Exists(
                effectiveArgs,
                arg => string.Equals(arg, "--startup", StringComparison.OrdinalIgnoreCase)
            );

            this.Width = 1366;
            this.Height = 860;
            this.MinimumSize = new Size(420, 480);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.ShowInTaskbar = true;

            if (_startedMinimized)
            {
                _maximizeOnFirstRestore = true;
                this.WindowState = FormWindowState.Minimized;
            }
            else
            {
                this.WindowState = FormWindowState.Maximized;
            }

            this.Text = "FISEHA — Hollow Concrete Block Manufacturing Management System";

            // Load application icon from Resources if available
            try
            {
                string iconPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Resources", "fiseha.ico");
                if (File.Exists(iconPath))
                {
                    this.Icon = new Icon(iconPath);
                }
            }
            catch
            {
                // Fallback to default form icon if unavailable
            }

            _dbManager = new DatabaseManager();
            _commandHandler = new BridgeCommandHandler(_dbManager, this);

            this.Resize += MainForm_Resize;
            this.FormClosing += MainForm_FormClosing;

            InitializeWebViewAsync();
        }

        private void InitializeComponent()
        {
            this.webView21 = new Microsoft.Web.WebView2.WinForms.WebView2();
            ((System.ComponentModel.ISupportInitialize)(this.webView21)).BeginInit();
            this.SuspendLayout();

            // 
            // webView21
            // 
            this.webView21.Dock = DockStyle.Fill;
            this.webView21.Location = new System.Drawing.Point(0, 0);
            this.webView21.Name = "webView21";
            this.webView21.Size = new System.Drawing.Size(1350, 821);
            this.webView21.TabIndex = 0;
            this.webView21.ZoomFactor = 1D;

            // 
            // MainForm
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(7F, 15F);
            this.AutoScaleMode = AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(1350, 821);
            this.Controls.Add(this.webView21);
            this.Name = "MainForm";
            this.Text = "FISEHA — Hollow Concrete Block Manufacturing Management System";
            ((System.ComponentModel.ISupportInitialize)(this.webView21)).EndInit();
            this.ResumeLayout(false);
        }

        private async void InitializeWebViewAsync()
        {
            try
            {
                // Store WebView2 cache and profile in LocalAppData to avoid permission issues
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string webViewUserDataFolder = Path.Combine(localAppData, "FISEHA", "WebView2Data");
                Directory.CreateDirectory(webViewUserDataFolder);

                var env = await CoreWebView2Environment.CreateAsync(null, webViewUserDataFolder, null);
                await webView21.EnsureCoreWebView2Async(env);

                // Configure WebView2 settings for offline desktop production
                webView21.CoreWebView2.Settings.IsStatusBarEnabled = false;
                webView21.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
                webView21.CoreWebView2.Settings.IsZoomControlEnabled = true;
                webView21.CoreWebView2.Settings.AreDevToolsEnabled = true;

                // Web message receiver for TypeScript-to-C# bridge
                webView21.CoreWebView2.WebMessageReceived += CoreWebView2_WebMessageReceived;

                // Serve offline bundled React frontend via secure virtual host mapping
                string wwwroot = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "wwwroot");
                string indexHtml = Path.Combine(wwwroot, "index.html");

                if (File.Exists(indexHtml))
                {
                    webView21.CoreWebView2.SetVirtualHostNameToFolderMapping(
                        "fiseha.local",
                        wwwroot,
                        CoreWebView2HostResourceAccessKind.Allow
                    );
                    webView21.CoreWebView2.Navigate("https://fiseha.local/index.html");
                }
                else
                {
                    // Fallback to local Vite development server if wwwroot is not yet built
                    webView21.CoreWebView2.Navigate("http://localhost:3000");
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    $"Failed to initialize WebView2 runtime: {ex.Message}\n\n" +
                    "Please ensure the Microsoft Edge WebView2 Runtime is installed on this system.",
                    "FISEHA WebView2 Initialization Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }

        private void CoreWebView2_WebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                string message = e.WebMessageAsJson;
                string responseJson = _commandHandler.HandleMessage(message);

                // Post response back to JavaScript
                webView21.CoreWebView2.PostWebMessageAsJson(responseJson);
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"Error processing WebMessage: {ex.Message}");
            }
        }

        public void ConfirmCloseFromBridge()
        {
            _isClosingConfirmed = true;
            _dbManager.CreateAutoBackup();
            this.Close();
        }

        private void MainForm_Resize(object? sender, EventArgs e)
        {
            if (_maximizeOnFirstRestore && this.WindowState == FormWindowState.Normal)
            {
                _maximizeOnFirstRestore = false;
                this.WindowState = FormWindowState.Maximized;
            }
        }

        private void MainForm_FormClosing(object? sender, FormClosingEventArgs e)
        {
            if (_isClosingConfirmed) return;

            var result = MessageBox.Show(
                "Are you sure you want to close FISEHA Manufacturing Management System?\n\nAll current production records are safely committed to local SQLite storage.",
                "Exit FISEHA",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );

            if (result == DialogResult.Yes)
            {
                _isClosingConfirmed = true;
                _dbManager.CreateAutoBackup();
            }
            else
            {
                e.Cancel = true;
            }
        }
    }
}
