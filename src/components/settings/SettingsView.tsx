import React, { useState, useEffect } from "react";
import { useData } from "../../context/DataContext";
import { PageHeader } from "../common/PageHeader";
import { Button } from "../common/Button";
import { notify } from "../../lib/notify";
import { desktopBridge } from "../../lib/desktopBridge";
import { normalizeLegacyHcbDescription, COMPANY_DEFAULTS } from "../../lib/constants";
import { KeyboardShortcutsModal } from "../common/KeyboardShortcutsModal";
import {
  formatComboLabel,
  useShortcutsConfig,
} from "../../lib/shortcuts";
import { APP_VERSION_LABEL } from "../../lib/version";
import { todayISO, formatDateWithDay } from "../../lib/format";
import {
  FISEHA_BACKUP_STATUS_CHANGED_EVENT,
  getBackupReminderStatus,
  recordBackupCompleted,
} from "../../lib/backupExtras";

export function SettingsView() {
  const {
    company,
    updateCompany,
    backupData,
    restoreData,
    hcbTypes,
    addHcbType,
    updateHcbType,
    deleteHcbType,
    productions,
    sales,
    orders,
    materialPurchases,
    pumicePurchases,
  } = useData();

  const hasFactoryData =
    productions.length + sales.length + orders.length + materialPurchases.length + pumicePurchases.length > 0;
  const [backupStatus, setBackupStatus] = useState(() =>
    getBackupReminderStatus({ hasData: hasFactoryData })
  );

  useEffect(() => {
    const refresh = () => setBackupStatus(getBackupReminderStatus({ hasData: hasFactoryData }));
    refresh();
    window.addEventListener(FISEHA_BACKUP_STATUS_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(FISEHA_BACKUP_STATUS_CHANGED_EVENT, refresh);
  }, [hasFactoryData]);

  const isDesktop = desktopBridge.isDesktop();
  const [desktopDbInfo, setDesktopDbInfo] = useState<{
    path?: string;
    sizeFormatted?: string;
    tableCount?: number;
    engine?: string;
  } | null>(null);
  const [shortcutsEditorOpen, setShortcutsEditorOpen] = useState<boolean>(false);
  const { bindings: shortcutBindings, hasCustomBindings, resetAllShortcuts } = useShortcutsConfig();

  useEffect(() => {
    if (!isDesktop) return;
    desktopBridge.getDbInfo().then((res) => {
      if (res.success && res.data) {
        setDesktopDbInfo(res.data);
      }
    });
  }, [isDesktop]);

  const [formData, setFormData] = useState({
    company_name: company.company_name,
    company_name_am: company.company_name_am ?? COMPANY_DEFAULTS.company_name_am ?? "",
    tin: company.tin || "",
    subtitle: company.subtitle,
    phone: company.phone,
    email: company.email,
    address: company.address,
    city: company.city,
    country: company.country || "Ethiopia",
    currency: company.currency,
    bank_account: company.bank_account || "",
  });

  const [thresholds, setThresholds] = useState({
    cement_low_threshold: company.cement_low_threshold,
    cement_critical_threshold: company.cement_critical_threshold,
  });

  const [isEditingCompany, setIsEditingCompany] = useState(false);

  useEffect(() => {
    if (!isEditingCompany) {
      setFormData({
        company_name: company.company_name,
        company_name_am: company.company_name_am ?? COMPANY_DEFAULTS.company_name_am ?? "",
        tin: company.tin || "",
        subtitle: company.subtitle,
        phone: company.phone,
        email: company.email,
        address: company.address,
        city: company.city,
        country: company.country || "Ethiopia",
        currency: company.currency,
        bank_account: company.bank_account || "",
      });
    }
    setThresholds({
      cement_low_threshold: company.cement_low_threshold,
      cement_critical_threshold: company.cement_critical_threshold,
    });
  }, [company, isEditingCompany]);


  // HCB Block Types Management State
  const [editingHcbType, setEditingHcbType] = useState<(typeof hcbTypes)[0] | null>(null);
  const [editHcbCode, setEditHcbCode] = useState("");
  const [editHcbName, setEditHcbName] = useState("");
  const [editHcbBlocksPerPanel, setEditHcbBlocksPerPanel] = useState("4");
  const [editHcbPanelsPerBag, setEditHcbPanelsPerBag] = useState("15");
  const [editHcbDefaultPrice, setEditHcbDefaultPrice] = useState("30");
  const [editHcbDesc, setEditHcbDesc] = useState("");
  const [isAddingHcbType, setIsAddingHcbType] = useState(false);
  const [newHcbCode, setNewHcbCode] = useState("");
  const [newHcbName, setNewHcbName] = useState("");
  const [newHcbBlocksPerPanel, setNewHcbBlocksPerPanel] = useState("4");
  const [newHcbPanelsPerBag, setNewHcbPanelsPerBag] = useState("15");
  const [newHcbDefaultPrice, setNewHcbDefaultPrice] = useState("30");
  const [newHcbDesc, setNewHcbDesc] = useState("");

  const openEditHcbType = (t: (typeof hcbTypes)[0]) => {
    setEditingHcbType(t);
    setEditHcbCode(t.code);
    setEditHcbName(t.name);
    setEditHcbBlocksPerPanel(String(t.blocks_per_panel || 4));
    setEditHcbPanelsPerBag(String(t.panels_per_cement_bag ?? 15));
    setEditHcbDefaultPrice(String(t.default_price || 30));
    setEditHcbDesc(normalizeLegacyHcbDescription(t.code, t.description));
  };

  const handleSaveEditHcbType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHcbType || !editHcbCode.trim() || !editHcbName.trim()) return;
    updateHcbType(editingHcbType.id, {
      code: editHcbCode.trim().toUpperCase(),
      name: editHcbName.trim(),
      blocks_per_panel: Math.max(1, Number(editHcbBlocksPerPanel) || 1),
      panels_per_cement_bag: Math.max(1, Number(editHcbPanelsPerBag) || 1),
      default_price: Math.max(0, Number(editHcbDefaultPrice) || 0),
      description: editHcbDesc.trim() || undefined,
    });
    setEditingHcbType(null);
    notify.success(`Updated ${editHcbCode.trim().toUpperCase()} specifications`);
  };

  const handleCreateHcbType = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHcbCode.trim() || !newHcbName.trim()) return;
    addHcbType({
      code: newHcbCode.trim().toUpperCase(),
      name: newHcbName.trim(),
      blocks_per_panel: Math.max(1, Number(newHcbBlocksPerPanel) || 1),
      panels_per_cement_bag: Math.max(1, Number(newHcbPanelsPerBag) || 1),
      default_price: Math.max(0, Number(newHcbDefaultPrice) || 0),
      description: newHcbDesc.trim() || undefined,
    });
    setNewHcbCode("");
    setNewHcbName("");
    setNewHcbBlocksPerPanel("4");
    setNewHcbPanelsPerBag("15");
    setNewHcbDefaultPrice("30");
    setNewHcbDesc("");
    setIsAddingHcbType(false);
  };


  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    updateCompany({
      ...formData,
    });
    setIsEditingCompany(false);
    notify.success("Company profile updated successfully");
  };

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();
    updateCompany({
      cement_low_threshold: Number(thresholds.cement_low_threshold),
      cement_critical_threshold: Number(thresholds.cement_critical_threshold),
    });
    notify.success("Cement thresholds updated successfully");
  };

  const handleExport = () => {
    const jsonStr = backupData();
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Fiseha_Birhane_Backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    recordBackupCompleted();
    notify.success("Complete database exported to JSON backup file");
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = ev.target?.result as string;
      if (content) {
        const ok = restoreData(content);
        if (ok) {
          notify.success("Database restored successfully from backup file");
        } else {
          notify.error("Invalid backup file format");
        }
      }
    };
    reader.readAsText(file);
  };

  const handleDesktopBackup = async () => {
    const saveChoice = await desktopBridge.selectBackupSavePath(
      `fiseha_sqlite_backup_${todayISO()}.db`
    );
    if (!saveChoice.success || !saveChoice.path) {
      if (saveChoice.error && !saveChoice.error.toLowerCase().includes("cancelled")) {
        notify.error(saveChoice.error);
      }
      return;
    }
    const res = await desktopBridge.backupDatabase(saveChoice.path);
    if (res.success) {
      recordBackupCompleted();
      notify.success(`SQLite database backed up to ${res.path || saveChoice.path}`);
    } else {
      notify.error(res.error || "Failed to backup SQLite database");
    }
  };

  const handleDesktopRestore = async () => {
    const fileChoice = await desktopBridge.selectBackupFile();
    if (!fileChoice.success || !fileChoice.path) {
      if (fileChoice.error && !fileChoice.error.toLowerCase().includes("cancelled")) {
        notify.error(fileChoice.error);
      }
      return;
    }
    const res = await desktopBridge.restoreDatabase(fileChoice.path);
    if (res.success) {
      notify.success("SQLite database restored cleanly. Reloading factory state...");
      setTimeout(() => window.location.reload(), 600);
    } else {
      notify.error(res.error || "Failed to restore SQLite database");
    }
  };

  const handleOpenDataFolder = async () => {
    const res = await desktopBridge.openDataFolder();
    if (!res.success && res.error) {
      notify.error(res.error);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Factory System Settings"
        subtitle="About company overview, cement threshold alerts, labour piece-rates, and database backup"
        actions={
          <span
            title="Current application build version"
            className="text-[11px] font-mono font-semibold text-slate-500"
          >
            {APP_VERSION_LABEL}
          </span>
        }
      />

      {/* About Company Section (Replaces input fields with rich overview) */}
      <div className="fiseha-card p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
          <div className="flex items-center gap-3.5">
            <div className="h-12 w-12 rounded bg-slate-900 text-white flex items-center justify-center font-black text-lg shrink-0">
              FM
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black text-foreground tracking-tight">
                  {company.company_name}
                </h2>
                {(company.company_name_am ?? COMPANY_DEFAULTS.company_name_am) && (
                  <span className="text-lg font-black text-slate-700 tracking-tight">
                    / {company.company_name_am ?? COMPANY_DEFAULTS.company_name_am}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-600" />
                  Active Industrial Plant
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 font-medium">
                {company.subtitle || "Manufacturing Management System"} • Hollow Concrete Blocks (HCB)
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setFormData({
                company_name: company.company_name,
                company_name_am: company.company_name_am ?? COMPANY_DEFAULTS.company_name_am ?? "",
                tin: company.tin || "",
                subtitle: company.subtitle,
                phone: company.phone,
                email: company.email,
                address: company.address,
                city: company.city,
                country: company.country || "Ethiopia",
                currency: company.currency,
                bank_account: company.bank_account || "",
              });
              setIsEditingCompany(true);
            }}
            className="text-xs self-start sm:self-center"
          >
            Edit Details
          </Button>
        </div>

        {/* Commercial Specifications & Contact Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 space-y-1">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
              Official Contact
            </span>
            <p className="text-sm font-black font-mono text-foreground">{company.phone || "Not Set"}</p>
            <p className="text-[10px] text-muted-foreground">Plant &amp; Dispatch Desk</p>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 space-y-1">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
              Company TIN
            </span>
            <p className="text-sm font-black font-mono text-foreground">{company.tin || "Not Set"}</p>
            <p className="text-[10px] text-muted-foreground">Tax Identification Number</p>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 space-y-1">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
              Company Email
            </span>
            <p className="text-sm font-black text-foreground truncate" title={company.email}>{company.email || "Not Set"}</p>
            <p className="text-[10px] text-muted-foreground">Invoicing &amp; Administration</p>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 space-y-1">
            <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block">
              Operating Currency
            </span>
            <p className="text-sm font-black text-foreground">{company.currency || "ETB"} (Ethiopian Birr)</p>
            <p className="text-[10px] text-muted-foreground">Standard Factory Currency</p>
          </div>
        </div>

        {/* Facility Location & Machinery Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 text-xs space-y-1">
            <span className="font-bold text-foreground block">Plant Location &amp; Yard Facility</span>
            <p className="text-muted-foreground">{company.address || "Not Set"}</p>
            <p className="font-medium text-foreground">{company.city || "Addis Ababa"}, {company.country || "Ethiopia"}</p>
          </div>

          <div className="p-3.5 rounded border border-slate-300 bg-slate-50 text-xs space-y-1">
            <span className="font-bold text-foreground block">Manufacturing &amp; Banking</span>
            <p className="text-muted-foreground">(M1) &amp; (M2) • Standard HCB 10, 15, 20 &amp; 24</p>
            <p className="font-medium text-foreground">
              Bank Account: <span className="font-mono font-bold">{company.bank_account || "Not Set"}</span>
            </p>
          </div>
        </div>
      </div>

      {/* Cement Inventory & Threshold Alerts Settings */}
      <div className="fiseha-card p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-300 pb-3">
          <h3 className="text-base font-bold text-foreground">Cement Stock Threshold Alerts</h3>
          <span className="text-xs text-muted-foreground">Automated inventory triggers</span>
        </div>

        <form onSubmit={handleSaveThresholds} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded border border-amber-300 bg-amber-50">
              <label className="fiseha-label text-amber-900 font-bold">
                Low Stock Warning (Bags)
              </label>
              <input
                type="number"
                min="1"
                value={thresholds.cement_low_threshold}
                onChange={(e) => setThresholds({ ...thresholds, cement_low_threshold: Number(e.target.value) })}
                className="fiseha-input font-bold"
              />
              <p className="text-[11px] text-muted-foreground mt-1">Triggers warning badge in sidebar &amp; dashboard</p>
            </div>

            <div className="p-3.5 rounded border border-red-300 bg-red-50">
              <label className="fiseha-label text-red-900 font-bold">
                Critical Emergency Alert (Bags)
              </label>
              <input
                type="number"
                min="1"
                value={thresholds.cement_critical_threshold}
                onChange={(e) => setThresholds({ ...thresholds, cement_critical_threshold: Number(e.target.value) })}
                className="fiseha-input font-bold"
              />
              <p className="text-[11px] text-muted-foreground mt-1">Triggers emergency procurement banners</p>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button type="submit">
              Save Thresholds
            </Button>
          </div>
        </form>
      </div>

      {/* Edit Company Profile Modal */}
      {isEditingCompany && (
        <div className="fixed inset-0 z-[60] overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-4 bg-black/50">
          <div
            className="glass-popup w-full max-w-2xl my-auto rounded p-4 sm:p-5 space-y-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-300">
              <h3 className="text-sm font-black uppercase text-foreground">Edit Company Details</h3>
              <button
                type="button"
                onClick={() => setIsEditingCompany(false)}
                className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveCompany} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="fiseha-label">Factory / Company Name</label>
                  <input
                    type="text"
                    required
                    value={formData.company_name}
                    onChange={(e) => setFormData({ ...formData, company_name: e.target.value })}
                    className="fiseha-input font-bold"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Company Name (Amharic / አማርኛ)</label>
                  <input
                    type="text"
                    placeholder="e.g. ፍሰሃ ብርሃኔ"
                    value={formData.company_name_am}
                    onChange={(e) => setFormData({ ...formData, company_name_am: e.target.value })}
                    className="fiseha-input font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="fiseha-label">Subtitle / Slogan</label>
                <input
                  type="text"
                  value={formData.subtitle}
                  onChange={(e) => setFormData({ ...formData, subtitle: e.target.value })}
                  className="fiseha-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="fiseha-label">Official Phone</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="fiseha-input font-mono"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Company TIN</label>
                  <input
                    type="text"
                    placeholder="e.g. 0012345678"
                    value={formData.tin}
                    onChange={(e) => setFormData({ ...formData, tin: e.target.value })}
                    className="fiseha-input font-mono"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Company Email</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="fiseha-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="fiseha-label">Plant Physical Address</label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    className="fiseha-input"
                  />
                </div>
                <div>
                  <label className="fiseha-label">City / Region</label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="fiseha-input"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Country</label>
                  <input
                    type="text"
                    value={formData.country}
                    onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                    className="fiseha-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="fiseha-label">Currency Unit</label>
                  <input
                    type="text"
                    value={formData.currency}
                    onChange={(e) => setFormData({ ...formData, currency: e.target.value })}
                    className="fiseha-input w-full sm:w-36"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Default Bank / Account Number</label>
                  <input
                    type="text"
                    placeholder="e.g. CBE 1000123456789"
                    value={formData.bank_account}
                    onChange={(e) => setFormData({ ...formData, bank_account: e.target.value })}
                    className="fiseha-input font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsEditingCompany(false)}
                  className="px-4 py-1.5 rounded border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <Button type="submit">
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Standard HCB Block Types */}
      <div className="fiseha-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300 pb-3">
          <h3 className="text-base font-bold text-foreground">Standard HCB Block Types</h3>
          <Button
            type="button"
            size="sm"
            onClick={() => setIsAddingHcbType(true)}
            className="text-xs font-bold cursor-pointer"
          >
            + Add Block Type
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {hcbTypes.map((t) => (
            <div key={t.id} className="fiseha-card p-3.5 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-foreground">{t.code}</span>
                  <button
                    type="button"
                    onClick={() => openEditHcbType(t)}
                    title={`Edit ${t.code}`}
                    className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10px] font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t.name}
                  {normalizeLegacyHcbDescription(t.code, t.description) ? ` · ${normalizeLegacyHcbDescription(t.code, t.description)}` : ""}
                </p>
                <p className="text-[10px] font-bold text-emerald-700 mt-0.5">
                  Default: {t.default_price || 30} Br
                </p>
              </div>
              <div className="text-right flex flex-col items-end gap-1">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300 bg-slate-100 text-slate-800 whitespace-nowrap">
                  {t.blocks_per_panel} blk / pnl
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-slate-700 whitespace-nowrap">
                  {t.panels_per_cement_bag ?? 15} pnl / bag
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Backup & Restore */}
      <div className="fiseha-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-3">
          <h3 className="text-base font-bold text-foreground">Data Protection &amp; Database Backup</h3>
          <span
            className={`inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-bold border ${
              backupStatus.neverBackedUp || (backupStatus.daysSinceBackup !== null && backupStatus.daysSinceBackup >= 7)
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-emerald-50 border-emerald-300 text-emerald-800"
            }`}
          >
            {backupStatus.neverBackedUp
              ? "No backup recorded yet"
              : backupStatus.daysSinceBackup === 0
              ? `Last backup: Today (${formatDateWithDay(todayISO())})`
              : `Last backup: ${backupStatus.daysSinceBackup} ${backupStatus.daysSinceBackup === 1 ? "day" : "days"} ago`}
          </span>
        </div>

        <p className="text-xs text-muted-foreground">
          All manufacturing records, sales ledgers, customer balances, Proforma Invoices, Official Letters, Saved Pumice Vendors, Price Calculator quotes, and stock states are stored locally offline. Download regular snapshot archives to safeguard operations.
        </p>

        {isDesktop && desktopDbInfo && (
          <div className="p-3 rounded border border-slate-300 bg-slate-50 text-xs space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">Local SQLite Engine:</span>
              <span className="font-mono text-slate-700">{desktopDbInfo.engine || "SQLite 3"} ({desktopDbInfo.tableCount || 21} tables)</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">Database File:</span>
              <span className="font-mono text-slate-700 break-all">{desktopDbInfo.path}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-foreground">Database Size:</span>
              <span className="font-mono text-slate-700">{desktopDbInfo.sizeFormatted || "0 KB"}</span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {isDesktop && (
            <>
              <Button onClick={handleDesktopBackup} variant="default" className="cursor-pointer text-xs font-bold">
                Backup SQLite Database (.db)
              </Button>
              <Button onClick={handleDesktopRestore} variant="outline" className="cursor-pointer text-xs font-bold">
                Restore SQLite Database (.db)
              </Button>
              <Button onClick={handleOpenDataFolder} variant="outline" className="cursor-pointer text-xs">
                Open Database Folder
              </Button>
            </>
          )}

          <Button onClick={handleExport} variant="outline" className="cursor-pointer text-xs">
            Export Complete Backup (JSON)
          </Button>

          <label className="fiseha-btn fiseha-btn-outline cursor-pointer inline-flex items-center text-xs">
            Restore JSON Backup File
            <input type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          </label>
        </div>
      </div>

      {/* Keyboard Shortcuts Customization */}
      <div className="fiseha-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-300 pb-3">
          <div>
            <h3 className="text-base font-bold text-foreground">
              Keyboard Shortcuts &amp; Custom Key Bindings
            </h3>
            <p className="text-xs text-muted-foreground">
              Edit <span className="font-mono font-bold">Alt+N</span> (New) or any action and screen shortcut to your preferred key combination
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasCustomBindings && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  resetAllShortcuts();
                  notify.success("All keyboard shortcuts restored to defaults.");
                }}
                className="text-xs font-bold cursor-pointer"
              >
                Reset All Defaults
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => setShortcutsEditorOpen(true)}
              className="text-xs font-bold cursor-pointer"
            >
              Edit Keyboard Shortcuts
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {shortcutBindings.slice(0, 8).map((item) => (
            <div
              key={item.id}
              onClick={() => setShortcutsEditorOpen(true)}
              className="p-3 rounded border border-slate-300 bg-slate-50 hover:border-slate-500 transition flex items-center justify-between gap-2 cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground truncate">{item.label}</p>
                <p className="text-[10px] text-muted-foreground">
                  {item.isCustom ? "Customized" : "Default"}
                </p>
              </div>
              <kbd className="px-2 py-0.5 rounded border border-slate-300 bg-white font-mono text-[11px] font-black text-foreground shrink-0">
                {formatComboLabel(item.combo)}
              </kbd>
            </div>
          ))}
        </div>
      </div>

      <KeyboardShortcutsModal
        open={shortcutsEditorOpen}
        onClose={() => setShortcutsEditorOpen(false)}
      />

      <div className="flex items-center justify-end pt-1">
        <span className="text-[11px] font-mono text-slate-500">
          Application Version {APP_VERSION_LABEL}
        </span>
      </div>


      {/* Edit HCB Block Type Modal */}
      {editingHcbType && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 flex items-center justify-center p-4">
          <div className="glass-popup max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300 pb-2.5">
              <div>
                <h3 className="text-sm font-black uppercase text-foreground">
                  Edit Block Type: {editingHcbType.code}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Update block dimensions, name, machine panel yield, and standard unit selling price
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHcbType(null)}
                className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleSaveEditHcbType} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Block Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editHcbCode}
                    onChange={(e) => setEditHcbCode(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold uppercase"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Display Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editHcbName}
                    onChange={(e) => setEditHcbName(e.target.value)}
                    className="fiseha-input h-9 text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Blocks Per Panel (Yield) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={editHcbBlocksPerPanel}
                    onChange={(e) => setEditHcbBlocksPerPanel(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Panels Per Bag (Cement) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    value={editHcbPanelsPerBag}
                    onChange={(e) => setEditHcbPanelsPerBag(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Default Price (Br / pc) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={editHcbDefaultPrice}
                    onChange={(e) => setEditHcbDefaultPrice(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Description / Specifications
                </label>
                <input
                  type="text"
                  value={editHcbDesc}
                  onChange={(e) => setEditHcbDesc(e.target.value)}
                  className="fiseha-input h-9 text-xs"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-300">
                <button
                  type="button"
                  onClick={() => {
                    deleteHcbType(editingHcbType.id);
                    setEditingHcbType(null);
                  }}
                  className="text-xs font-bold text-red-700 hover:bg-red-50 px-3 py-1.5 rounded border border-red-300 cursor-pointer"
                >
                  Delete Type
                </button>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setEditingHcbType(null)}
                    className="cursor-pointer text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="cursor-pointer text-xs font-bold"
                  >
                    Save Changes
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add HCB Block Type Modal */}
      {isAddingHcbType && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 flex items-center justify-center p-4">
          <div className="glass-popup max-w-lg w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-300 pb-2.5">
              <div>
                <h3 className="text-sm font-black uppercase text-foreground">Add New Block Type</h3>
                <p className="text-xs text-muted-foreground">
                  Add a new block product specification to your factory catalog
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingHcbType(false)}
                className="px-2 py-0.5 rounded border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleCreateHcbType} className="space-y-4 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Block Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. HCB 20, Hourdis 15"
                    value={newHcbCode}
                    onChange={(e) => setNewHcbCode(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold uppercase"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Display Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 20cm Hollow Block"
                    value={newHcbName}
                    onChange={(e) => setNewHcbName(e.target.value)}
                    className="fiseha-input h-9 text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Blocks Per Panel (Yield) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    placeholder="e.g. 4"
                    value={newHcbBlocksPerPanel}
                    onChange={(e) => setNewHcbBlocksPerPanel(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Panels Per Bag (Cement) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="1"
                    placeholder="e.g. 15"
                    value={newHcbPanelsPerBag}
                    onChange={(e) => setNewHcbPanelsPerBag(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-foreground mb-1">
                    Default Price (Br / pc) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="e.g. 34"
                    value={newHcbDefaultPrice}
                    onChange={(e) => setNewHcbDefaultPrice(e.target.value)}
                    className="fiseha-input h-9 text-xs font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Description / Specifications
                </label>
                <input
                  type="text"
                  placeholder="e.g. High strength vibration-compacted"
                  value={newHcbDesc}
                  onChange={(e) => setNewHcbDesc(e.target.value)}
                  className="fiseha-input h-9 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-300">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddingHcbType(false)}
                  className="cursor-pointer text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="cursor-pointer text-xs font-bold"
                >
                  Save Block Type
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
