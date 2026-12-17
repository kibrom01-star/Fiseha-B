using System;
using System.Collections.Generic;
using System.IO;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace FISEHA.Desktop.Database
{
    public class DatabaseManager
    {
        private readonly string _dbPath;
        private readonly string _connectionString;

        public static readonly string[] AllTables = new string[]
        {
            "kv_store",
            "app_settings",
            "machines",
            "hcb_types",
            "customers",
            "suppliers",
            "sales",
            "payments",
            "customer_orders",
            "order_dispatches",
            "productions",
            "material_purchases",
            "pumice_purchases",
            "supplier_payments",
            "expenses",
            "cement_other_uses",
            "cement_transactions",
            "hcb_stock_transactions",
            "labour_rates",
            "labour_payments",
            "vat_purchases",
            "payroll_taxes",
            "tax_settlements",
            "manual_vat_sales",
            "internal_transfers",
            "pumice_transactions",
            "audit_logs"
        };

        private static readonly Dictionary<string, string> JsCollectionToTableMap = new(StringComparer.OrdinalIgnoreCase)
        {
            { "machines", "machines" },
            { "hcbTypes", "hcb_types" },
            { "hcb_types", "hcb_types" },
            { "customers", "customers" },
            { "suppliers", "suppliers" },
            { "sales", "sales" },
            { "payments", "payments" },
            { "orders", "customer_orders" },
            { "customer_orders", "customer_orders" },
            { "order_dispatches", "order_dispatches" },
            { "productions", "productions" },
            { "materialPurchases", "material_purchases" },
            { "material_purchases", "material_purchases" },
            { "pumicePurchases", "pumice_purchases" },
            { "pumice_purchases", "pumice_purchases" },
            { "supplierPayments", "supplier_payments" },
            { "supplier_payments", "supplier_payments" },
            { "expenses", "expenses" },
            { "cementOtherUses", "cement_other_uses" },
            { "cement_other_uses", "cement_other_uses" },
            { "cementTransactions", "cement_transactions" },
            { "cement_transactions", "cement_transactions" },
            { "hcbTransactions", "hcb_stock_transactions" },
            { "hcb_stock_transactions", "hcb_stock_transactions" },
            { "labourRates", "labour_rates" },
            { "labour_rates", "labour_rates" },
            { "labourPayments", "labour_payments" },
            { "labour_payments", "labour_payments" },
            { "vatPurchases", "vat_purchases" },
            { "vat_purchases", "vat_purchases" },
            { "payrollTaxes", "payroll_taxes" },
            { "payroll_taxes", "payroll_taxes" },
            { "taxSettlements", "tax_settlements" },
            { "tax_settlements", "tax_settlements" },
            { "manualVatSales", "manual_vat_sales" },
            { "manual_vat_sales", "manual_vat_sales" },
            { "internalTransfers", "internal_transfers" },
            { "internal_transfers", "internal_transfers" },
            { "pumiceTransactions", "pumice_transactions" },
            { "pumice_transactions", "pumice_transactions" },
            { "auditLogs", "audit_logs" },
            { "audit_logs", "audit_logs" }
        };

        public DatabaseManager()
        {
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string fisehaDir = Path.Combine(appData, "FISEHA");
            Directory.CreateDirectory(fisehaDir);

            _dbPath = Path.Combine(fisehaDir, "fiseha_production.db");
            _connectionString = $"Data Source={_dbPath}";

            InitializeDatabase();
            MigrateLegacyDataIfAvailable();
        }

        public string GetDatabasePath() => _dbPath;

        public void InitializeDatabase()
        {
            using var connection = new SqliteConnection(_connectionString);
            connection.Open();

            // Enable WAL mode with FULL synchronous commits for crash-safe persistence on sudden PC shutdown
            using (var walCmd = new SqliteCommand("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;", connection))
            {
                walCmd.ExecuteNonQuery();
            }

            string createTablesSql = @"
                -- 1. Key-Value Storage
                CREATE TABLE IF NOT EXISTS kv_store (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                -- 2. Company & Application Settings
                CREATE TABLE IF NOT EXISTS app_settings (
                    id TEXT PRIMARY KEY,
                    settings_json TEXT NOT NULL
                );

                -- 3. Production Machines (M1, M2, M3)
                CREATE TABLE IF NOT EXISTS machines (
                    id TEXT PRIMARY KEY,
                    code TEXT NOT NULL,
                    name TEXT NOT NULL,
                    status TEXT NOT NULL,
                    operator_name TEXT,
                    machine_operator_rate REAL,
                    machine_operator_rate_unit TEXT,
                    mixer_operator_name TEXT,
                    mixer_operator_rate REAL,
                    mixer_operator_rate_unit TEXT,
                    notes TEXT
                );

                -- 4. HCB Block Types (HCB 10, 15, 20, 24)
                CREATE TABLE IF NOT EXISTS hcb_types (
                    id TEXT PRIMARY KEY,
                    code TEXT NOT NULL,
                    name TEXT NOT NULL,
                    blocks_per_panel INTEGER NOT NULL,
                    default_price REAL NOT NULL,
                    description TEXT
                );

                -- 5. Customers
                CREATE TABLE IF NOT EXISTS customers (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    phone TEXT,
                    tin TEXT,
                    address TEXT,
                    truck_plate TEXT,
                    driver_name TEXT,
                    account_type TEXT,
                    credit_limit REAL,
                    notes TEXT,
                    password_pin TEXT,
                    email TEXT,
                    created_at TEXT
                );

                -- 6. Raw Material Suppliers
                CREATE TABLE IF NOT EXISTS suppliers (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    phone TEXT,
                    material_type TEXT,
                    address TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 7. Sales Invoices
                CREATE TABLE IF NOT EXISTS sales (
                    id TEXT PRIMARY KEY,
                    invoice_no TEXT NOT NULL,
                    date TEXT NOT NULL,
                    customer_id TEXT,
                    customer_name TEXT,
                    customer_phone TEXT,
                    customer_tin TEXT,
                    machine_id TEXT,
                    hcb_type_id TEXT,
                    quantity REAL NOT NULL,
                    unit_price REAL NOT NULL,
                    items_json TEXT,
                    with_vat INTEGER,
                    with_wht INTEGER,
                    wht_amount REAL,
                    total_price REAL NOT NULL,
                    loading_status TEXT,
                    loaded_by TEXT,
                    driver_name TEXT,
                    truck_plate TEXT,
                    dispatcher_name TEXT,
                    site_delivery INTEGER,
                    delivery_location TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 8. Customer Payments
                CREATE TABLE IF NOT EXISTS payments (
                    id TEXT PRIMARY KEY,
                    sale_id TEXT,
                    amount REAL NOT NULL,
                    method TEXT NOT NULL,
                    reference_number TEXT,
                    reference_no TEXT,
                    date TEXT NOT NULL,
                    note TEXT,
                    created_at TEXT
                );

                -- 9. Customer Quotations & Orders
                CREATE TABLE IF NOT EXISTS customer_orders (
                    id TEXT PRIMARY KEY,
                    order_number TEXT NOT NULL,
                    customer_id TEXT,
                    customer_name TEXT,
                    customer_phone TEXT,
                    customer_tin TEXT,
                    customer_account_type TEXT,
                    hcb_type_id TEXT,
                    quantity REAL NOT NULL,
                    items_json TEXT,
                    dispatched_quantity REAL,
                    delivery_location TEXT,
                    loading_status TEXT,
                    customer_notes TEXT,
                    unit_price REAL,
                    with_vat INTEGER,
                    with_wht INTEGER,
                    wht_amount REAL,
                    delivery_fee REAL,
                    total_price REAL,
                    price_set_by TEXT,
                    price_set_at TEXT,
                    owner_notes TEXT,
                    status TEXT NOT NULL,
                    confirmed_at TEXT,
                    created_sale_id TEXT,
                    sale_invoice_no TEXT,
                    paid_amount REAL,
                    payment_method TEXT,
                    created_at TEXT
                );

                -- 10. Multi-Trip Order Dispatches
                CREATE TABLE IF NOT EXISTS order_dispatches (
                    id TEXT PRIMARY KEY,
                    order_id TEXT NOT NULL,
                    order_number TEXT,
                    trip_number INTEGER NOT NULL,
                    date TEXT NOT NULL,
                    machine_id TEXT,
                    hcb_type_id TEXT,
                    quantity REAL NOT NULL,
                    items_json TEXT,
                    truck_plate TEXT,
                    driver_name TEXT,
                    dispatcher_name TEXT,
                    loading_status TEXT,
                    loaded_by TEXT,
                    site_delivery INTEGER,
                    delivery_location TEXT,
                    created_sale_id TEXT,
                    sale_invoice_no TEXT,
                    paid_amount REAL,
                    payment_method TEXT,
                    unit_price REAL,
                    with_vat INTEGER,
                    with_wht INTEGER,
                    wht_amount REAL,
                    notes TEXT,
                    created_at TEXT
                );

                -- 11. Manufacturing Production Records
                CREATE TABLE IF NOT EXISTS productions (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    machine_id TEXT NOT NULL,
                    hcb_type_id TEXT NOT NULL,
                    cement_bags_used REAL NOT NULL,
                    panels_per_cement_bag REAL NOT NULL,
                    total_panels REAL NOT NULL,
                    blocks_per_panel REAL NOT NULL,
                    total_blocks REAL NOT NULL,
                    broken_blocks REAL NOT NULL,
                    good_blocks REAL NOT NULL,
                    notes TEXT,
                    created_at TEXT
                );

                -- 12. Material Purchases (Cement, Chemical, Aggregates)
                CREATE TABLE IF NOT EXISTS material_purchases (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    material_name TEXT NOT NULL,
                    cement_type TEXT,
                    supplier_name TEXT NOT NULL,
                    machine_id TEXT,
                    quantity REAL NOT NULL,
                    unit TEXT NOT NULL,
                    unit_price REAL NOT NULL,
                    total_price REAL NOT NULL,
                    payment_status TEXT,
                    paid_amount REAL,
                    payment_method TEXT NOT NULL,
                    unloaded_by_labour INTEGER,
                    unloading_rate REAL,
                    reference_no TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 13. Pumice Purchases (Truck Trips)
                CREATE TABLE IF NOT EXISTS pumice_purchases (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    machine_id TEXT,
                    owner_name TEXT,
                    supplier_driver_name TEXT NOT NULL,
                    truck_plate_number TEXT,
                    material_place TEXT,
                    quantity_trucks REAL NOT NULL,
                    unit TEXT NOT NULL,
                    unit_price REAL NOT NULL,
                    total_price REAL NOT NULL,
                    payment_status TEXT NOT NULL,
                    paid_amount REAL NOT NULL,
                    payment_method TEXT NOT NULL,
                    reference_no TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 14. Supplier Payments
                CREATE TABLE IF NOT EXISTS supplier_payments (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    supplier_name TEXT NOT NULL,
                    purchase_id TEXT,
                    material_name TEXT,
                    amount REAL NOT NULL,
                    method TEXT NOT NULL,
                    reference_no TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 15. Factory Operating Expenses
                CREATE TABLE IF NOT EXISTS expenses (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    expense_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    price REAL NOT NULL,
                    paid_to TEXT,
                    payment_method TEXT NOT NULL,
                    receipt_no TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 16. Cement Other Uses
                CREATE TABLE IF NOT EXISTS cement_other_uses (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    machine_id TEXT,
                    quantity_bags REAL NOT NULL,
                    purpose TEXT NOT NULL,
                    responsible_person TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 17. Cement Stock Ledger Transactions
                CREATE TABLE IF NOT EXISTS cement_transactions (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    machine_id TEXT,
                    type TEXT NOT NULL,
                    quantity_bags REAL NOT NULL,
                    ref_id TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 18. HCB Stock Ledger Transactions
                CREATE TABLE IF NOT EXISTS hcb_stock_transactions (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    machine_id TEXT NOT NULL,
                    hcb_type_id TEXT NOT NULL,
                    type TEXT NOT NULL,
                    quantity REAL NOT NULL,
                    ref_id TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 19. Labour Rate Master List
                CREATE TABLE IF NOT EXISTS labour_rates (
                    id TEXT PRIMARY KEY,
                    rate_type TEXT NOT NULL,
                    unit TEXT NOT NULL,
                    rate_amount REAL NOT NULL,
                    effective_date TEXT,
                    description TEXT
                );

                -- 20. Labour Payroll & Payouts
                CREATE TABLE IF NOT EXISTS labour_payments (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    worker_name TEXT NOT NULL,
                    labour_rate_id TEXT,
                    labour_rate_type TEXT,
                    quantity_or_units REAL NOT NULL,
                    unit_rate REAL NOT NULL,
                    total_amount REAL NOT NULL,
                    payment_method TEXT NOT NULL,
                    voucher_no TEXT,
                    notes TEXT,
                    week_start TEXT,
                    week_end TEXT,
                    items_json TEXT,
                    created_at TEXT
                );

                -- 21. VAT Purchases Ledger
                CREATE TABLE IF NOT EXISTS vat_purchases (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    supplier_name TEXT NOT NULL,
                    supplier_tin TEXT,
                    invoice_no TEXT NOT NULL,
                    material_or_service TEXT NOT NULL,
                    before_vat_amount REAL NOT NULL,
                    vat_amount REAL NOT NULL,
                    with_wht INTEGER,
                    wht_amount REAL,
                    total_amount REAL NOT NULL,
                    payment_method TEXT,
                    payment_status TEXT,
                    return_enabled INTEGER,
                    return_account TEXT,
                    vat_deduction_pct REAL,
                    vat_deduction_amount REAL,
                    returned_amount REAL,
                    linked_expense_id TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 22. Payroll Taxes Ledger
                CREATE TABLE IF NOT EXISTS payroll_taxes (
                    id TEXT PRIMARY KEY,
                    period TEXT NOT NULL,
                    date TEXT NOT NULL,
                    department_or_group TEXT NOT NULL,
                    gross_salary REAL,
                    total_payable REAL NOT NULL,
                    status TEXT NOT NULL,
                    notes TEXT,
                    created_at TEXT
                );

                -- 23. Government Tax Settlements
                CREATE TABLE IF NOT EXISTS tax_settlements (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    tax_type TEXT NOT NULL,
                    tax_period TEXT NOT NULL,
                    amount_paid REAL NOT NULL,
                    payment_method TEXT NOT NULL,
                    reference_no TEXT,
                    tax_office TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 24. Manual VAT Sales Ledger
                CREATE TABLE IF NOT EXISTS manual_vat_sales (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    invoice_no TEXT NOT NULL,
                    customer_name TEXT NOT NULL,
                    customer_tin TEXT,
                    before_vat_amount REAL NOT NULL,
                    with_vat INTEGER,
                    vat_amount REAL NOT NULL,
                    with_wht INTEGER,
                    wht_amount REAL NOT NULL,
                    total_amount REAL NOT NULL,
                    deposit_account TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 25. Internal Cash & Bank Transfers
                CREATE TABLE IF NOT EXISTS internal_transfers (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    from_account TEXT NOT NULL,
                    to_account TEXT NOT NULL,
                    amount REAL NOT NULL,
                    reference_no TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 26. Pumice Stock Ledger Transactions
                CREATE TABLE IF NOT EXISTS pumice_transactions (
                    id TEXT PRIMARY KEY,
                    date TEXT NOT NULL,
                    type TEXT NOT NULL,
                    quantity_trucks REAL NOT NULL,
                    ref_id TEXT,
                    notes TEXT,
                    created_at TEXT
                );

                -- 27. Audit Trail Logs
                CREATE TABLE IF NOT EXISTS audit_logs (
                    id TEXT PRIMARY KEY,
                    timestamp TEXT NOT NULL,
                    action TEXT NOT NULL,
                    module TEXT NOT NULL,
                    details TEXT,
                    user TEXT
                );

                -- Performance Indexes
                CREATE INDEX IF NOT EXISTS idx_sales_date ON sales(date);
                CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);
                CREATE INDEX IF NOT EXISTS idx_payments_sale ON payments(sale_id);
                CREATE INDEX IF NOT EXISTS idx_orders_customer ON customer_orders(customer_id);
                CREATE INDEX IF NOT EXISTS idx_dispatches_order ON order_dispatches(order_id);
                CREATE INDEX IF NOT EXISTS idx_productions_date ON productions(date);
                CREATE INDEX IF NOT EXISTS idx_material_purchases_date ON material_purchases(date);
                CREATE INDEX IF NOT EXISTS idx_pumice_purchases_date ON pumice_purchases(date);
                CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);
                CREATE INDEX IF NOT EXISTS idx_cement_tx_date ON cement_transactions(date);
                CREATE INDEX IF NOT EXISTS idx_hcb_tx_date ON hcb_stock_transactions(date);
                CREATE INDEX IF NOT EXISTS idx_vat_purchases_date ON vat_purchases(date);
                CREATE INDEX IF NOT EXISTS idx_manual_vat_sales_date ON manual_vat_sales(date);
                CREATE INDEX IF NOT EXISTS idx_internal_transfers_date ON internal_transfers(date);
                CREATE INDEX IF NOT EXISTS idx_pumice_tx_date ON pumice_transactions(date);
            ";

            using var cmd = new SqliteCommand(createTablesSql, connection);
            cmd.ExecuteNonQuery();

            // Non-destructive column migrations for older local DB files
            EnsureColumnExists(connection, "payments", "reference_no", "TEXT");
            EnsureColumnExists(connection, "customers", "tin", "TEXT");
            EnsureColumnExists(connection, "customers", "truck_plate", "TEXT");
            EnsureColumnExists(connection, "customers", "driver_name", "TEXT");
            EnsureColumnExists(connection, "customers", "invoice_prefix", "TEXT");
            EnsureColumnExists(connection, "hcb_types", "panels_per_cement_bag", "REAL");
            EnsureColumnExists(connection, "sales", "customer_tin", "TEXT");
            EnsureColumnExists(connection, "sales", "fs_no", "TEXT");
            EnsureColumnExists(connection, "sales", "items_json", "TEXT");
            EnsureColumnExists(connection, "sales", "loaded_by", "TEXT");
            EnsureColumnExists(connection, "sales", "driver_name", "TEXT");
            EnsureColumnExists(connection, "sales", "truck_plate", "TEXT");
            EnsureColumnExists(connection, "sales", "dispatcher_name", "TEXT");
            EnsureColumnExists(connection, "customer_orders", "customer_tin", "TEXT");
            EnsureColumnExists(connection, "customer_orders", "items_json", "TEXT");
            EnsureColumnExists(connection, "order_dispatches", "hcb_type_id", "TEXT");
            EnsureColumnExists(connection, "order_dispatches", "fs_no", "TEXT");
            EnsureColumnExists(connection, "order_dispatches", "items_json", "TEXT");
            EnsureColumnExists(connection, "material_purchases", "cement_type", "TEXT");
            EnsureColumnExists(connection, "material_purchases", "payment_status", "TEXT");
            EnsureColumnExists(connection, "material_purchases", "paid_amount", "REAL");
            EnsureColumnExists(connection, "material_purchases", "payment_method", "TEXT");
            EnsureColumnExists(connection, "pumice_purchases", "payment_status", "TEXT");
            EnsureColumnExists(connection, "pumice_purchases", "paid_amount", "REAL");
            EnsureColumnExists(connection, "pumice_purchases", "payment_method", "TEXT");
            EnsureColumnExists(connection, "expenses", "linked_vat_purchase_id", "TEXT");
            EnsureColumnExists(connection, "labour_payments", "items_json", "TEXT");
        }

        private static void EnsureColumnExists(SqliteConnection conn, string tableName, string columnName, string columnDef)
        {
            var cols = GetTableColumns(conn, tableName);
            if (!cols.Contains(columnName))
            {
                using var cmd = new SqliteCommand($"ALTER TABLE {tableName} ADD COLUMN {columnName} {columnDef};", conn);
                cmd.ExecuteNonQuery();
            }
        }

        private static HashSet<string> GetTableColumns(SqliteConnection conn, string tableName, SqliteTransaction? transaction = null)
        {
            var cols = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            using var cmd = new SqliteCommand($"PRAGMA table_info({tableName});", conn, transaction);
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                cols.Add(reader.GetString(1));
            }
            return cols;
        }

        public string GetInfo()
        {
            long fileSizeBytes = 0;
            if (File.Exists(_dbPath))
            {
                fileSizeBytes = new FileInfo(_dbPath).Length;
            }

            var tableCounts = new Dictionary<string, long>();
            using var connection = new SqliteConnection(_connectionString);
            connection.Open();

            foreach (var table in AllTables)
            {
                using var cmd = new SqliteCommand($"SELECT COUNT(*) FROM {table}", connection);
                tableCounts[table] = Convert.ToInt64(cmd.ExecuteScalar() ?? 0);
            }

            return JsonSerializer.Serialize(new
            {
                path = _dbPath,
                sizeBytes = fileSizeBytes,
                sizeFormatted = $"{fileSizeBytes / 1024.0:F1} KB",
                tableCount = AllTables.Length,
                tables = tableCounts,
                status = "connected",
                engine = "SQLite 3 (Microsoft.Data.Sqlite)",
                walEnabled = true
            });
        }

        private List<Dictionary<string, object>> ReadTableRows(SqliteConnection conn, string tableName)
        {
            var list = new List<Dictionary<string, object>>();
            using var cmd = new SqliteCommand($"SELECT * FROM {tableName}", conn);
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var row = new Dictionary<string, object>();
                for (int i = 0; i < reader.FieldCount; i++)
                {
                    string name = reader.GetName(i);
                    object val = reader.GetValue(i);
                    row[name] = val is DBNull ? null! : val;
                }
                list.Add(row);
            }
            return list;
        }

        public string GetAllData()
        {
            var result = new Dictionary<string, object>();
            using var connection = new SqliteConnection(_connectionString);
            connection.Open();

            // Read app_settings -> company
            var settingsRows = ReadTableRows(connection, "app_settings");
            var defaultSetting = settingsRows.Find(r => r.TryGetValue("id", out var id) && id?.ToString() == "default");
            if (defaultSetting != null && defaultSetting.TryGetValue("settings_json", out var sj) && sj != null)
            {
                try
                {
                    result["company"] = JsonSerializer.Deserialize<object>(sj.ToString()!)!;
                }
                catch { }
            }

            // Read kv_store -> hcbValuationRates etc.
            var kvRows = ReadTableRows(connection, "kv_store");
            foreach (var kv in kvRows)
            {
                string? key = kv.TryGetValue("key", out var k) ? k?.ToString() : null;
                string? val = kv.TryGetValue("value", out var v) ? v?.ToString() : null;
                if (!string.IsNullOrEmpty(key) && !string.IsNullOrEmpty(val))
                {
                    try
                    {
                        result[key] = JsonSerializer.Deserialize<object>(val)!;
                    }
                    catch
                    {
                        result[key] = val;
                    }
                }
            }

            // Read orders + attach dispatches
            var orderDispatches = ReadTableRows(connection, "order_dispatches");
            var dispatchesByOrder = new Dictionary<string, List<Dictionary<string, object>>>();
            foreach (var d in orderDispatches)
            {
                ConvertBoolInt(d, "site_delivery");
                ConvertBoolInt(d, "with_vat");
                ConvertBoolInt(d, "with_wht");
                HydrateItemsJson(d);
                string oid = d.TryGetValue("order_id", out var o) ? o?.ToString() ?? "" : "";
                if (!dispatchesByOrder.ContainsKey(oid)) dispatchesByOrder[oid] = new List<Dictionary<string, object>>();
                dispatchesByOrder[oid].Add(d);
            }

            var orders = ReadTableRows(connection, "customer_orders");
            foreach (var ord in orders)
            {
                ConvertBoolInt(ord, "with_vat");
                ConvertBoolInt(ord, "with_wht");
                HydrateItemsJson(ord);
                string id = ord.TryGetValue("id", out var o) ? o?.ToString() ?? "" : "";
                if (dispatchesByOrder.TryGetValue(id, out var dList))
                {
                    dList.Sort((a, b) =>
                    {
                        double ta = a.TryGetValue("trip_number", out var va) && va != null ? Convert.ToDouble(va) : 0;
                        double tb = b.TryGetValue("trip_number", out var vb) && vb != null ? Convert.ToDouble(vb) : 0;
                        return ta.CompareTo(tb);
                    });
                    ord["dispatches"] = dList;
                }
            }

            var sales = ReadTableRows(connection, "sales");
            foreach (var s in sales)
            {
                ConvertBoolInt(s, "with_vat");
                ConvertBoolInt(s, "with_wht");
                ConvertBoolInt(s, "site_delivery");
                HydrateItemsJson(s);
            }

            var matPurchases = ReadTableRows(connection, "material_purchases");
            foreach (var mp in matPurchases)
            {
                ConvertBoolInt(mp, "unloaded_by_labour");
            }

            var labourPayments = ReadTableRows(connection, "labour_payments");
            foreach (var lp in labourPayments)
            {
                HydrateItemsJson(lp);
            }

            var vatPurchases = ReadTableRows(connection, "vat_purchases");
            foreach (var vp in vatPurchases)
            {
                ConvertBoolInt(vp, "with_wht");
                ConvertBoolInt(vp, "return_enabled");
            }

            var manualVatSales = ReadTableRows(connection, "manual_vat_sales");
            foreach (var ms in manualVatSales)
            {
                ConvertBoolInt(ms, "with_vat");
                ConvertBoolInt(ms, "with_wht");
            }

            result["machines"] = ReadTableRows(connection, "machines");
            result["hcbTypes"] = ReadTableRows(connection, "hcb_types");
            result["customers"] = ReadTableRows(connection, "customers");
            result["suppliers"] = ReadTableRows(connection, "suppliers");
            result["sales"] = sales;
            result["payments"] = ReadTableRows(connection, "payments");
            result["orders"] = orders;
            result["productions"] = ReadTableRows(connection, "productions");
            result["materialPurchases"] = matPurchases;
            result["pumicePurchases"] = ReadTableRows(connection, "pumice_purchases");
            result["supplierPayments"] = ReadTableRows(connection, "supplier_payments");
            result["expenses"] = ReadTableRows(connection, "expenses");
            result["cementOtherUses"] = ReadTableRows(connection, "cement_other_uses");
            result["cementTransactions"] = ReadTableRows(connection, "cement_transactions");
            result["hcbTransactions"] = ReadTableRows(connection, "hcb_stock_transactions");
            result["labourRates"] = ReadTableRows(connection, "labour_rates");
            result["labourPayments"] = labourPayments;
            result["vatPurchases"] = vatPurchases;
            result["payrollTaxes"] = ReadTableRows(connection, "payroll_taxes");
            result["taxSettlements"] = ReadTableRows(connection, "tax_settlements");
            result["manualVatSales"] = manualVatSales;
            result["internalTransfers"] = ReadTableRows(connection, "internal_transfers");
            result["pumiceTransactions"] = ReadTableRows(connection, "pumice_transactions");
            result["auditLogs"] = ReadTableRows(connection, "audit_logs");

            return JsonSerializer.Serialize(result);
        }

        private static void ConvertBoolInt(Dictionary<string, object> row, string key)
        {
            if (row.TryGetValue(key, out var val) && val != null)
            {
                if (val is long l) row[key] = l != 0;
                else if (val is int i) row[key] = i != 0;
            }
        }

        private static void HydrateItemsJson(Dictionary<string, object> row)
        {
            if (row.TryGetValue("items_json", out var ij) && ij != null && !string.IsNullOrWhiteSpace(ij.ToString()))
            {
                try
                {
                    row["items"] = JsonSerializer.Deserialize<object>(ij.ToString()!)!;
                }
                catch { }
            }
            row.Remove("items_json");
        }

        public void SaveAllData(string json)
        {
            var data = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(json);
            if (data == null) return;

            using var connection = new SqliteConnection(_connectionString);
            connection.Open();
            using var transaction = connection.BeginTransaction();

            try
            {
                // 1. Save Company Settings -> app_settings
                if (data.TryGetValue("company", out var companyElem) && companyElem.ValueKind == JsonValueKind.Object)
                {
                    using var cmd = new SqliteCommand(
                        "INSERT OR REPLACE INTO app_settings (id, settings_json) VALUES (@id, @json)",
                        connection, transaction);
                    cmd.Parameters.AddWithValue("@id", "default");
                    cmd.Parameters.AddWithValue("@json", companyElem.GetRawText());
                    cmd.ExecuteNonQuery();
                }

                // 2. Save hcbValuationRates -> kv_store
                if (data.TryGetValue("hcbValuationRates", out var valRatesElem) && valRatesElem.ValueKind == JsonValueKind.Object)
                {
                    using var cmd = new SqliteCommand(
                        "INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (@k, @v, @u)",
                        connection, transaction);
                    cmd.Parameters.AddWithValue("@k", "hcbValuationRates");
                    cmd.Parameters.AddWithValue("@v", valRatesElem.GetRawText());
                    cmd.Parameters.AddWithValue("@u", DateTime.UtcNow.ToString("o"));
                    cmd.ExecuteNonQuery();
                }

                // 2b. Save centralized document collections in kv_store if present
                var kvMirrorPairs = new (string prop, string kvKey)[]
                {
                    ("proformaInvoices", "fiseha_proforma_invoices_v1"),
                    ("officialLetters", "fiseha_official_letters_v1"),
                    ("supplyAgreements", "fiseha_supply_agreements_v1"),
                };
                foreach (var (prop, kvKey) in kvMirrorPairs)
                {
                    if (data.TryGetValue(prop, out var arrElem) && arrElem.ValueKind == JsonValueKind.Array)
                    {
                        using var cmd = new SqliteCommand(
                            "INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (@k, @v, @u)",
                            connection, transaction);
                        cmd.Parameters.AddWithValue("@k", kvKey);
                        cmd.Parameters.AddWithValue("@v", arrElem.GetRawText());
                        cmd.Parameters.AddWithValue("@u", DateTime.UtcNow.ToString("o"));
                        cmd.ExecuteNonQuery();
                    }
                }

                // 3. Map & persist all array collections
                var collectionToTable = new Dictionary<string, string>
                {
                    { "machines", "machines" },
                    { "hcbTypes", "hcb_types" },
                    { "customers", "customers" },
                    { "suppliers", "suppliers" },
                    { "sales", "sales" },
                    { "payments", "payments" },
                    { "orders", "customer_orders" },
                    { "productions", "productions" },
                    { "materialPurchases", "material_purchases" },
                    { "pumicePurchases", "pumice_purchases" },
                    { "supplierPayments", "supplier_payments" },
                    { "expenses", "expenses" },
                    { "cementOtherUses", "cement_other_uses" },
                    { "cementTransactions", "cement_transactions" },
                    { "hcbTransactions", "hcb_stock_transactions" },
                    { "labourRates", "labour_rates" },
                    { "labourPayments", "labour_payments" },
                    { "vatPurchases", "vat_purchases" },
                    { "payrollTaxes", "payroll_taxes" },
                    { "taxSettlements", "tax_settlements" },
                    { "manualVatSales", "manual_vat_sales" },
                    { "internalTransfers", "internal_transfers" },
                    { "pumiceTransactions", "pumice_transactions" },
                    { "auditLogs", "audit_logs" }
                };

                var dispatchRows = new List<Dictionary<string, object>>();

                foreach (var kvp in collectionToTable)
                {
                    string jsKey = kvp.Key;
                    string tableName = kvp.Value;

                    JsonElement arrayElem;
                    if (data.TryGetValue(jsKey, out var found1)) arrayElem = found1;
                    else if (data.TryGetValue(tableName, out var found2)) arrayElem = found2;
                    else continue;

                    if (arrayElem.ValueKind != JsonValueKind.Array) continue;

                    var validColumns = GetTableColumns(connection, tableName, transaction);

                    // Replace table snapshot cleanly inside transaction so deletions propagate
                    using (var clearCmd = new SqliteCommand($"DELETE FROM {tableName}", connection, transaction))
                    {
                        clearCmd.ExecuteNonQuery();
                    }

                    foreach (var item in arrayElem.EnumerateArray())
                    {
                        var dict = ExtractDictionary(item);

                        // Extract nested order dispatches into order_dispatches
                        if (tableName == "customer_orders" && item.TryGetProperty("dispatches", out var dispElem) && dispElem.ValueKind == JsonValueKind.Array)
                        {
                            foreach (var dItem in dispElem.EnumerateArray())
                            {
                                var dDict = ExtractDictionary(dItem);
                                if (dItem.TryGetProperty("items", out var dItemsElem) && dItemsElem.ValueKind == JsonValueKind.Array)
                                {
                                    dDict["items_json"] = dItemsElem.GetRawText();
                                }
                                if (dDict.ContainsKey("id")) dispatchRows.Add(dDict);
                            }
                        }

                        // Serialize nested items array into items_json for orders, sales, and labour_payments
                        if ((tableName == "labour_payments" || tableName == "customer_orders" || tableName == "sales" || tableName == "order_dispatches")
                            && item.TryGetProperty("items", out var itemsElem)
                            && itemsElem.ValueKind == JsonValueKind.Array)
                        {
                            dict["items_json"] = itemsElem.GetRawText();
                        }

                        InsertDictRow(connection, transaction, tableName, validColumns, dict);
                    }
                }

                // Persist order_dispatches
                if (data.ContainsKey("orders") || data.ContainsKey("order_dispatches"))
                {
                    var dispCols = GetTableColumns(connection, "order_dispatches", transaction);
                    using (var clearDisp = new SqliteCommand("DELETE FROM order_dispatches", connection, transaction))
                    {
                        clearDisp.ExecuteNonQuery();
                    }
                    foreach (var dDict in dispatchRows)
                    {
                        InsertDictRow(connection, transaction, "order_dispatches", dispCols, dDict);
                    }
                }

                transaction.Commit();
            }
            catch
            {
                transaction.Rollback();
                throw;
            }
        }

        private static Dictionary<string, object> ExtractDictionary(JsonElement item)
        {
            var dict = new Dictionary<string, object>();
            if (item.ValueKind != JsonValueKind.Object) return dict;

            foreach (var prop in item.EnumerateObject())
            {
                switch (prop.Value.ValueKind)
                {
                    case JsonValueKind.String:
                        dict[prop.Name] = prop.Value.GetString()!;
                        break;
                    case JsonValueKind.Number:
                        dict[prop.Name] = prop.Value.GetDouble();
                        break;
                    case JsonValueKind.True:
                        dict[prop.Name] = 1;
                        break;
                    case JsonValueKind.False:
                        dict[prop.Name] = 0;
                        break;
                    case JsonValueKind.Null:
                        dict[prop.Name] = DBNull.Value;
                        break;
                    default:
                        dict[prop.Name] = prop.Value.GetRawText();
                        break;
                }
            }
            return dict;
        }

        private static void InsertDictRow(
            SqliteConnection connection,
            SqliteTransaction? transaction,
            string tableName,
            HashSet<string> validColumns,
            Dictionary<string, object> dict)
        {
            if (!dict.ContainsKey("id")) return;

            var columns = new List<string>();
            var values = new List<string>();
            var parameters = new List<SqliteParameter>();

            int idx = 0;
            foreach (var kv in dict)
            {
                if (!validColumns.Contains(kv.Key)) continue;
                columns.Add(kv.Key);
                values.Add($"@p{idx}");
                parameters.Add(new SqliteParameter($"@p{idx}", kv.Value ?? DBNull.Value));
                idx++;
            }

            if (columns.Count == 0) return;

            string sql = $"INSERT OR REPLACE INTO {tableName} ({string.Join(", ", columns)}) VALUES ({string.Join(", ", values)})";
            using var cmd = new SqliteCommand(sql, connection, transaction);
            cmd.Parameters.AddRange(parameters);
            cmd.ExecuteNonQuery();
        }

        public void SaveEntity(string tableName, Dictionary<string, object> entity)
        {
            string resolvedTable = ResolveTableName(tableName);

            using var connection = new SqliteConnection(_connectionString);
            connection.Open();

            if (resolvedTable == "app_settings" || resolvedTable == "company_settings")
            {
                string id = entity.TryGetValue("id", out var idVal) ? idVal?.ToString() ?? "default" : "default";
                string json = entity.TryGetValue("settings_json", out var sj) ? sj?.ToString() ?? "{}" : JsonSerializer.Serialize(entity);
                using var cmd = new SqliteCommand("INSERT OR REPLACE INTO app_settings (id, settings_json) VALUES (@id, @json)", connection);
                cmd.Parameters.AddWithValue("@id", id);
                cmd.Parameters.AddWithValue("@json", json);
                cmd.ExecuteNonQuery();
                return;
            }

            if (resolvedTable == "kv_store")
            {
                string key = entity.TryGetValue("key", out var k) ? k?.ToString() ?? "" : "";
                if (string.IsNullOrEmpty(key)) return;
                string val = entity.TryGetValue("value", out var v) ? v?.ToString() ?? "{}" : "{}";
                using var cmd = new SqliteCommand("INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (@k, @v, @u)", connection);
                cmd.Parameters.AddWithValue("@k", key);
                cmd.Parameters.AddWithValue("@v", val);
                cmd.Parameters.AddWithValue("@u", DateTime.UtcNow.ToString("o"));
                cmd.ExecuteNonQuery();
                return;
            }

            if (!entity.ContainsKey("id")) return;
            var validColumns = GetTableColumns(connection, resolvedTable);
            var normalized = new Dictionary<string, object>();
            foreach (var kv in entity)
            {
                if (kv.Value is JsonElement je)
                {
                    normalized[kv.Key] = je.ValueKind switch
                    {
                        JsonValueKind.String => je.GetString()!,
                        JsonValueKind.Number => je.GetDouble(),
                        JsonValueKind.True => 1,
                        JsonValueKind.False => 0,
                        JsonValueKind.Null => DBNull.Value,
                        _ => je.GetRawText()
                    };
                }
                else
                {
                    normalized[kv.Key] = kv.Value ?? DBNull.Value;
                }
            }

            if (normalized.TryGetValue("items", out var itemsRaw) && validColumns.Contains("items_json") && !normalized.ContainsKey("items_json"))
            {
                if (itemsRaw is string itemsStr && !string.IsNullOrWhiteSpace(itemsStr))
                {
                    normalized["items_json"] = itemsStr;
                }
                else if (itemsRaw != null && itemsRaw != DBNull.Value)
                {
                    normalized["items_json"] = JsonSerializer.Serialize(itemsRaw);
                }
            }

            InsertDictRow(connection, null, resolvedTable, validColumns, normalized);
        }

        public void DeleteEntity(string tableName, string id)
        {
            string resolvedTable = ResolveTableName(tableName);

            using var connection = new SqliteConnection(_connectionString);
            connection.Open();
            string sql = $"DELETE FROM {resolvedTable} WHERE id = @id";
            using var cmd = new SqliteCommand(sql, connection);
            cmd.Parameters.AddWithValue("@id", id);
            cmd.ExecuteNonQuery();
        }

        private static string ResolveTableName(string tableName)
        {
            string lower = tableName.Trim().ToLowerInvariant();
            if (Array.IndexOf(AllTables, lower) >= 0) return lower;
            if (JsCollectionToTableMap.TryGetValue(tableName.Trim(), out var mapped)) return mapped;
            throw new ArgumentException($"Invalid table name '{tableName}'.");
        }

        public string Backup(string destinationPath)
        {
            if (!File.Exists(_dbPath))
            {
                throw new FileNotFoundException("FISEHA database file not found to backup.");
            }

            // Flush WAL to main DB file before copying
            using (var connection = new SqliteConnection(_connectionString))
            {
                connection.Open();
                using var walFlush = new SqliteCommand("PRAGMA wal_checkpoint(TRUNCATE);", connection);
                walFlush.ExecuteNonQuery();
            }

            string targetDir = Path.GetDirectoryName(destinationPath)!;
            if (!string.IsNullOrEmpty(targetDir))
            {
                Directory.CreateDirectory(targetDir);
            }

            File.Copy(_dbPath, destinationPath, true);
            return destinationPath;
        }

        public string? CreateAutoBackup(int maxToKeep = 10)
        {
            try
            {
                if (!File.Exists(_dbPath)) return null;

                string fisehaDir = Path.GetDirectoryName(_dbPath)!;
                string backupsDir = Path.Combine(fisehaDir, "backups");
                Directory.CreateDirectory(backupsDir);

                string destPath = Path.Combine(backupsDir, $"fiseha_auto_{DateTime.Now:yyyyMMdd_HHmmss}.db");
                Backup(destPath);

                // Retain only the latest N automatic backups
                var files = new DirectoryInfo(backupsDir).GetFiles("fiseha_auto_*.db");
                Array.Sort(files, (a, b) => b.CreationTimeUtc.CompareTo(a.CreationTimeUtc));
                for (int i = maxToKeep; i < files.Length; i++)
                {
                    try { files[i].Delete(); } catch { }
                }

                return destPath;
            }
            catch
            {
                return null;
            }
        }

        public void Restore(string sourcePath)
        {
            if (!File.Exists(sourcePath))
            {
                throw new FileNotFoundException("Source backup file not found.");
            }

            // Verify backup file integrity before replacing active DB
            using (var testConn = new SqliteConnection($"Data Source={sourcePath};Mode=ReadOnly"))
            {
                testConn.Open();
                using var verifyCmd = new SqliteCommand("PRAGMA integrity_check;", testConn);
                var result = verifyCmd.ExecuteScalar()?.ToString();
                if (result != "ok")
                {
                    throw new InvalidDataException("Backup file failed SQLite integrity check.");
                }
            }

            SqliteConnection.ClearAllPools();

            // Safe rollback backup (with WAL checkpointed) before replacing active database
            string safetyPath = _dbPath + $".backup_{DateTime.Now:yyyyMMdd_HHmmss}.bak";
            if (File.Exists(_dbPath))
            {
                Backup(safetyPath);
            }

            SqliteConnection.ClearAllPools();

            // Remove any leftover SQLite WAL/SHM/journal sidecar files from the previous DB
            // so stale WAL frames are never replayed onto the restored database file.
            foreach (var suffix in new[] { "-wal", "-shm", "-journal" })
            {
                string sidecarPath = _dbPath + suffix;
                if (File.Exists(sidecarPath))
                {
                    File.Delete(sidecarPath);
                }
            }

            File.Copy(sourcePath, _dbPath, true);
            InitializeDatabase();
        }

        private void MigrateLegacyDataIfAvailable()
        {
            try
            {
                // Check if current DB already has data
                using (var conn = new SqliteConnection(_connectionString))
                {
                    conn.Open();
                    using var checkCmd = new SqliteCommand("SELECT COUNT(*) FROM sales", conn);
                    long count = Convert.ToInt64(checkCmd.ExecuteScalar() ?? 0);
                    if (count > 0) return;
                }

                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

                string[] candidatePaths = new string[]
                {
                    Path.Combine(appData, "fiseha", "fiseha.db"),
                    Path.Combine(appData, "com.fiseha.app", "fiseha.db"),
                    Path.Combine(localAppData, "fiseha", "fiseha.db"),
                    Path.Combine(localAppData, "fiseha_tauri.db")
                };

                foreach (var legacyPath in candidatePaths)
                {
                    if (File.Exists(legacyPath))
                    {
                        Restore(legacyPath);
                        break;
                    }
                }
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine($"Legacy data migration skipped or failed: {ex.Message}");
            }
        }
    }
}
