using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using System.Windows.Forms;
using Microsoft.Win32;
using FISEHA.Desktop.Database;

namespace FISEHA.Desktop.WebBridge
{
    public class BridgeCommandRequest
    {
        public string? id { get; set; }
        public string? cmd { get; set; }
        public Dictionary<string, object>? args { get; set; }
    }

    public class BridgeCommandHandler
    {
        private const string AutoStartRunKeyPath = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
        private const string AutoStartValueName = "FISEHAManufacturing";

        private readonly DatabaseManager _dbManager;
        private readonly Form _parentForm;

        public BridgeCommandHandler(DatabaseManager dbManager, Form parentForm)
        {
            _dbManager = dbManager;
            _parentForm = parentForm;
        }

        private static string GetExpectedAutoStartCommand()
        {
            return $"\"{Application.ExecutablePath}\" --startup";
        }

        public string HandleMessage(string jsonMessage)
        {
            string reqId = "";
            try
            {
                var req = JsonSerializer.Deserialize<BridgeCommandRequest>(jsonMessage);
                if (req == null || string.IsNullOrEmpty(req.cmd))
                {
                    return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Invalid command request." });
                }

                reqId = req.id ?? "";

                switch (req.cmd)
                {
                    case "db_get_info":
                    {
                        var infoJson = _dbManager.GetInfo();
                        var infoObj = JsonSerializer.Deserialize<Dictionary<string, object>>(infoJson);
                        return JsonSerializer.Serialize(new { id = reqId, success = true, data = infoObj });
                    }

                    case "db_get_all_data":
                    {
                        var allDataJson = _dbManager.GetAllData();
                        var allDataObj = JsonSerializer.Deserialize<Dictionary<string, object>>(allDataJson);
                        return JsonSerializer.Serialize(new { id = reqId, success = true, data = allDataObj });
                    }

                    case "db_save_all_data":
                    {
                        if (req.args != null && req.args.ContainsKey("data"))
                        {
                            string dataRaw = JsonSerializer.Serialize(req.args["data"]);
                            _dbManager.SaveAllData(dataRaw);
                            return JsonSerializer.Serialize(new { id = reqId, success = true });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Missing 'data' argument in db_save_all_data." });
                    }

                    case "db_save_entity":
                    {
                        if (req.args != null && req.args.ContainsKey("table") && req.args.ContainsKey("entity"))
                        {
                            string table = req.args["table"].ToString()!;
                            var entityJson = JsonSerializer.Serialize(req.args["entity"]);
                            var entityDict = JsonSerializer.Deserialize<Dictionary<string, object>>(entityJson);
                            if (entityDict != null)
                            {
                                _dbManager.SaveEntity(table, entityDict);
                                return JsonSerializer.Serialize(new { id = reqId, success = true });
                            }
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Invalid table or entity arguments." });
                    }

                    case "db_delete_entity":
                    {
                        if (req.args != null && req.args.ContainsKey("table") && req.args.ContainsKey("id"))
                        {
                            string table = req.args["table"].ToString()!;
                            string id = req.args["id"].ToString()!;
                            _dbManager.DeleteEntity(table, id);
                            return JsonSerializer.Serialize(new { id = reqId, success = true });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Invalid table or id arguments." });
                    }

                    case "db_backup":
                    {
                        string destinationPath = "";
                        if (req.args != null && req.args.ContainsKey("destinationPath") && req.args["destinationPath"] != null)
                        {
                            destinationPath = req.args["destinationPath"].ToString()!;
                        }
                        else if (req.args != null && req.args.ContainsKey("path") && req.args["path"] != null)
                        {
                            destinationPath = req.args["path"].ToString()!;
                        }

                        if (string.IsNullOrEmpty(destinationPath))
                        {
                            _parentForm.Invoke((MethodInvoker)delegate
                            {
                                using var sfd = new SaveFileDialog();
                                sfd.Title = "Backup FISEHA SQLite Database";
                                sfd.Filter = "SQLite Backup (*.db)|*.db|All Files (*.*)|*.*";
                                sfd.FileName = $"fiseha_backup_{DateTime.Now:yyyyMMdd_HHmmss}.db";
                                if (sfd.ShowDialog(_parentForm) == DialogResult.OK)
                                {
                                    destinationPath = sfd.FileName;
                                }
                            });
                        }

                        if (!string.IsNullOrEmpty(destinationPath))
                        {
                            string finalPath = _dbManager.Backup(destinationPath);
                            return JsonSerializer.Serialize(new { id = reqId, success = true, path = finalPath });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Backup cancelled by user." });
                    }

                    case "db_restore":
                    {
                        string sourcePath = "";
                        if (req.args != null && req.args.ContainsKey("sourcePath") && req.args["sourcePath"] != null)
                        {
                            sourcePath = req.args["sourcePath"].ToString()!;
                        }
                        else if (req.args != null && req.args.ContainsKey("path") && req.args["path"] != null)
                        {
                            sourcePath = req.args["path"].ToString()!;
                        }

                        if (string.IsNullOrEmpty(sourcePath))
                        {
                            _parentForm.Invoke((MethodInvoker)delegate
                            {
                                using var ofd = new OpenFileDialog();
                                ofd.Title = "Select FISEHA SQLite Backup to Restore";
                                ofd.Filter = "SQLite Backup (*.db;*.sqlite;*.bak)|*.db;*.sqlite;*.bak|All Files (*.*)|*.*";
                                if (ofd.ShowDialog(_parentForm) == DialogResult.OK)
                                {
                                    sourcePath = ofd.FileName;
                                }
                            });
                        }

                        if (!string.IsNullOrEmpty(sourcePath))
                        {
                            _dbManager.Restore(sourcePath);
                            return JsonSerializer.Serialize(new { id = reqId, success = true, path = sourcePath });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Restore cancelled by user." });
                    }

                    case "db_open_data_folder":
                    {
                        string dbFolder = Path.GetDirectoryName(_dbManager.GetDatabasePath())!;
                        if (Directory.Exists(dbFolder))
                        {
                            System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo()
                            {
                                FileName = dbFolder,
                                UseShellExecute = true,
                                Verb = "open"
                            });
                            return JsonSerializer.Serialize(new { id = reqId, success = true, path = dbFolder });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Database directory not found." });
                    }

                    case "dialog_select_backup_file":
                    {
                        string selectedFile = "";
                        _parentForm.Invoke((MethodInvoker)delegate
                        {
                            using var ofd = new OpenFileDialog();
                            ofd.Title = "Select FISEHA Database Backup File";
                            ofd.Filter = "SQLite / JSON Backup (*.db;*.sqlite;*.bak;*.json)|*.db;*.sqlite;*.bak;*.json|All Files (*.*)|*.*";
                            if (ofd.ShowDialog(_parentForm) == DialogResult.OK)
                            {
                                selectedFile = ofd.FileName;
                            }
                        });

                        if (!string.IsNullOrEmpty(selectedFile))
                        {
                            return JsonSerializer.Serialize(new { id = reqId, success = true, path = selectedFile });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "File selection cancelled." });
                    }

                    case "dialog_select_backup_save_path":
                    {
                        string selectedSavePath = "";
                        string defaultName = req.args != null && req.args.ContainsKey("suggestedName")
                            ? req.args["suggestedName"].ToString()!
                            : $"fiseha_backup_{DateTime.Now:yyyyMMdd_HHmmss}.db";

                        _parentForm.Invoke((MethodInvoker)delegate
                        {
                            using var sfd = new SaveFileDialog();
                            sfd.Title = "Select FISEHA Backup Save Location";
                            sfd.Filter = "SQLite Backup (*.db)|*.db|JSON Backup (*.json)|*.json|All Files (*.*)|*.*";
                            sfd.FileName = defaultName;
                            if (sfd.ShowDialog(_parentForm) == DialogResult.OK)
                            {
                                selectedSavePath = sfd.FileName;
                            }
                        });

                        if (!string.IsNullOrEmpty(selectedSavePath))
                        {
                            return JsonSerializer.Serialize(new { id = reqId, success = true, path = selectedSavePath });
                        }
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = "Save path selection cancelled." });
                    }

                    case "app_confirm_close":
                    {
                        _parentForm.Invoke((MethodInvoker)delegate
                        {
                            if (_parentForm is MainForm mf)
                                mf.ConfirmCloseFromBridge();
                            else
                                _parentForm.Close();
                        });
                        return JsonSerializer.Serialize(new { id = reqId, success = true });
                    }

                    case "app_cancel_close":
                    {
                        return JsonSerializer.Serialize(new { id = reqId, success = true });
                    }

                    case "app_get_autostart":
                    {
                        bool enabled = false;
                        string expectedCmd = GetExpectedAutoStartCommand();
                        string? currentVal = null;
                        using (var key = Registry.CurrentUser.OpenSubKey(AutoStartRunKeyPath, false))
                        {
                            currentVal = key?.GetValue(AutoStartValueName)?.ToString();
                            enabled = !string.IsNullOrWhiteSpace(currentVal);
                        }

                        if (enabled && currentVal != null && !currentVal.Contains("--startup", StringComparison.OrdinalIgnoreCase))
                        {
                            using var writableKey = Registry.CurrentUser.OpenSubKey(AutoStartRunKeyPath, true);
                            writableKey?.SetValue(AutoStartValueName, expectedCmd, RegistryValueKind.String);
                        }

                        return JsonSerializer.Serialize(new
                        {
                            id = reqId,
                            success = true,
                            data = new { enabled, executablePath = Application.ExecutablePath, command = expectedCmd }
                        });
                    }

                    case "app_set_autostart":
                    {
                        bool enabled = false;
                        if (req.args != null && req.args.TryGetValue("enabled", out var enabledObj) && enabledObj != null)
                        {
                            if (enabledObj is JsonElement je)
                                enabled = je.ValueKind == JsonValueKind.True;
                            else if (enabledObj is bool b)
                                enabled = b;
                            else
                                bool.TryParse(enabledObj.ToString(), out enabled);
                        }

                        string expectedCmd = GetExpectedAutoStartCommand();
                        using (var key = Registry.CurrentUser.OpenSubKey(AutoStartRunKeyPath, true) ?? Registry.CurrentUser.CreateSubKey(AutoStartRunKeyPath, true))
                        {
                            if (key != null)
                            {
                                if (enabled)
                                    key.SetValue(AutoStartValueName, expectedCmd, RegistryValueKind.String);
                                else
                                    key.DeleteValue(AutoStartValueName, false);
                            }
                        }

                        if (!enabled)
                        {
                            try
                            {
                                string startupFolder = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
                                if (!string.IsNullOrEmpty(startupFolder))
                                {
                                    string legacyLnk = Path.Combine(startupFolder, "FISEHA.lnk");
                                    if (File.Exists(legacyLnk)) File.Delete(legacyLnk);
                                }
                            }
                            catch
                            {
                                // Non-fatal cleanup error
                            }
                        }

                        return JsonSerializer.Serialize(new
                        {
                            id = reqId,
                            success = true,
                            data = new { enabled, executablePath = Application.ExecutablePath, command = expectedCmd }
                        });
                    }

                    default:
                    {
                        return JsonSerializer.Serialize(new { id = reqId, success = false, error = $"Unknown bridge command: '{req.cmd}'" });
                    }
                }
            }
            catch (Exception ex)
            {
                return JsonSerializer.Serialize(new { id = reqId, success = false, error = ex.Message });
            }
        }
    }
}
