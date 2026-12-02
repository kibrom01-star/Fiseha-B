import { useState, useMemo, useEffect } from "react";
import { useData } from "../../context/DataContext";
import type { LetterFontSize, LetterLanguage, OfficialLetter } from "../../types";
import { PageHeader } from "../common/PageHeader";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { EthiopianDateInput } from "../common/EthiopianDateInput";
import { AutocompleteInput } from "../common/AutocompleteInput";
import {
  buildSavedCustomerSuggestions,
  type SavedCustomerSuggestion,
} from "../../lib/entitySuggestions";
import { todayISO } from "../../lib/format";
import { notifyError, notifySuccess } from "../../lib/notify";
import { useShortcutNew } from "../../lib/shortcuts";
import {
  LETTER_CLOSINGS,
  LETTER_FONT_SIZE_CLASSES,
  LETTER_FONT_SIZE_OPTIONS,
  LETTER_SALUTATIONS,
  OFFICIAL_LETTERS_STORAGE_KEY,
  formatLetterDate,
  getNextLetterRefNo,
  mapClosingForLanguage,
  mapSalutationForLanguage,
  normalizeFontSize,
  switchRefNoLanguage,
  updateRefNoYearForDate,
} from "../../lib/letterUtils";
import { OfficialLetterModal } from "./OfficialLetterModal";
import {
  clearDraft,
  FISEHA_DRAFTS_HYDRATED_EVENT,
  loadDraft,
  saveDraft,
  saveKvMirror,
} from "../../lib/draftStorage";

function loadLetters(): OfficialLetter[] {
  try {
    const raw = localStorage.getItem(OFFICIAL_LETTERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function OfficialLettersView() {
  const { customers = [], sales = [], orders = [] } = useData();
  const initialDraft = useMemo(() => loadDraft<any>("official_letter"), []);

  const [letters, setLetters] = useState<OfficialLetter[]>(() => loadLetters());
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState<boolean>(() => Boolean(initialDraft?.isOpen));
  const [editingId, setEditingId] = useState<string | null>(() => initialDraft?.data?.editingId ?? null);
  const [printingLetter, setPrintingLetter] = useState<OfficialLetter | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [draftRecovered, setDraftRecovered] = useState<boolean>(() => Boolean(initialDraft?.isOpen));

  useEffect(() => {
    try {
      localStorage.setItem(OFFICIAL_LETTERS_STORAGE_KEY, JSON.stringify(letters));
      saveKvMirror(OFFICIAL_LETTERS_STORAGE_KEY, letters);
    } catch {
      // ignore storage quota errors
    }
  }, [letters]);

  // Editor form state
  const [language, setLanguage] = useState<LetterLanguage>(() => initialDraft?.data?.language || "am");
  const [refNo, setRefNo] = useState<string>(() => initialDraft?.data?.refNo || "");
  const [letterDate, setLetterDate] = useState<string>(() => initialDraft?.data?.letterDate || todayISO());
  const [fontSize, setFontSize] = useState<LetterFontSize>(() =>
    normalizeFontSize(initialDraft?.data?.fontSize ?? 14)
  );
  const [recipientName, setRecipientName] = useState<string>(
    () => initialDraft?.data?.recipientName || ""
  );
  const [recipientOrganization, setRecipientOrganization] = useState<string>(
    () => initialDraft?.data?.recipientOrganization || ""
  );
  const [recipientAddress, setRecipientAddress] = useState<string>(
    () => initialDraft?.data?.recipientAddress || ""
  );
  const [subject, setSubject] = useState<string>(() => initialDraft?.data?.subject || "");
  const [salutation, setSalutation] = useState<string>(
    () => initialDraft?.data?.salutation || LETTER_SALUTATIONS[0].am
  );
  const [body, setBody] = useState<string>(() => initialDraft?.data?.body || "");
  const [closing, setClosing] = useState<string>(
    () => initialDraft?.data?.closing || LETTER_CLOSINGS[0].am
  );

  useEffect(() => {
    const handleHydrated = () => {
      try {
        const refreshed = loadLetters();
        if (refreshed.length > 0) setLetters(refreshed);
      } catch {}
      if (!modalOpen) {
        const d = loadDraft<any>("official_letter");
        if (d?.isOpen && d.data) {
          setEditingId(d.data.editingId ?? null);
          setLanguage(d.data.language || "am");
          setRefNo(d.data.refNo || "");
          setLetterDate(d.data.letterDate || todayISO());
          setFontSize(normalizeFontSize(d.data.fontSize ?? 14));
          setRecipientName(d.data.recipientName || "");
          setRecipientOrganization(d.data.recipientOrganization || "");
          setRecipientAddress(d.data.recipientAddress || "");
          setSubject(d.data.subject || "");
          setSalutation(d.data.salutation || LETTER_SALUTATIONS[0].am);
          setBody(d.data.body || "");
          setClosing(d.data.closing || LETTER_CLOSINGS[0].am);
          setDraftRecovered(true);
          setModalOpen(true);
        }
      }
    };
    window.addEventListener(FISEHA_DRAFTS_HYDRATED_EVENT, handleHydrated);
    return () => window.removeEventListener(FISEHA_DRAFTS_HYDRATED_EVENT, handleHydrated);
  }, [modalOpen]);

  useEffect(() => {
    if (!modalOpen) return;
    saveDraft(
      "official_letter",
      {
        editingId,
        language,
        refNo,
        letterDate,
        fontSize,
        recipientName,
        recipientOrganization,
        recipientAddress,
        subject,
        salutation,
        body,
        closing,
      },
      {
        isOpen: true,
        summary: subject.trim() || refNo.trim() || "Draft",
      }
    );
  }, [
    modalOpen,
    editingId,
    language,
    refNo,
    letterDate,
    fontSize,
    recipientName,
    recipientOrganization,
    recipientAddress,
    subject,
    salutation,
    body,
    closing,
  ]);

  const closeLetterModal = () => {
    setModalOpen(false);
    setDraftRecovered(false);
    clearDraft("official_letter");
  };

  const savedCustomerSuggestions = useMemo(
    () => buildSavedCustomerSuggestions({ customers, sales, orders }),
    [customers, sales, orders]
  );

  const handleOpenNew = () => {
    const today = todayISO();
    const defaultLang: LetterLanguage = "am";
    setEditingId(null);
    setLanguage(defaultLang);
    setLetterDate(today);
    setRefNo(getNextLetterRefNo(letters, defaultLang, today));
    setFontSize(14);
    setRecipientName("");
    setRecipientOrganization("");
    setRecipientAddress("");
    setSubject("");
    setSalutation(LETTER_SALUTATIONS[0][defaultLang]);
    setBody("");
    setClosing(LETTER_CLOSINGS[0][defaultLang]);
    setDraftRecovered(false);
    setModalOpen(true);
  };

  useShortcutNew(handleOpenNew);

  const handleOpenEdit = (letter: OfficialLetter) => {
    const lang: LetterLanguage = letter.language === "en" ? "en" : "am";
    setEditingId(letter.id);
    setLanguage(lang);
    setRefNo(letter.ref_no);
    setLetterDate(letter.date || todayISO());
    setFontSize(normalizeFontSize(letter.font_size));
    setRecipientName(letter.recipient_name || "");
    setRecipientOrganization(letter.recipient_organization || "");
    setRecipientAddress(letter.recipient_address || "");
    setSubject(letter.subject || "");
    setSalutation(letter.salutation || LETTER_SALUTATIONS[0][lang]);
    setBody(letter.body || "");
    setClosing(letter.closing || LETTER_CLOSINGS[0][lang]);
    setDraftRecovered(false);
    setModalOpen(true);
  };

  const handleLanguageSwitch = (nextLang: LetterLanguage) => {
    if (nextLang === language) return;
    setLanguage(nextLang);
    setRefNo((prev) => switchRefNoLanguage(prev, nextLang));
    setSalutation((prev) => mapSalutationForLanguage(prev, nextLang));
    setClosing((prev) => mapClosingForLanguage(prev, nextLang));
  };

  const handleDateChange = (newIsoDate: string) => {
    setLetterDate(newIsoDate);
    if (!editingId) {
      setRefNo((prev) => updateRefNoYearForDate(prev, newIsoDate));
    }
  };

  const applyCustomerSuggestion = (item: SavedCustomerSuggestion) => {
    setRecipientName(item.name);
    if (item.address) {
      setRecipientAddress(item.address);
    }
  };

  const saveLetter = (andPrint: boolean) => {
    if (!refNo.trim()) {
      notifyError("Reference Number is required.");
      return;
    }
    if (!letterDate.trim()) {
      notifyError("Letter Date is required.");
      return;
    }
    if (!subject.trim()) {
      notifyError("Subject Line is required.");
      return;
    }
    if (!body.trim()) {
      notifyError("Letter Body Paragraphs are required.");
      return;
    }

    const nowISO = new Date().toISOString();
    const existing = editingId ? letters.find((l) => l.id === editingId) : undefined;

    const record: OfficialLetter = {
      id: editingId || "ltr-" + Math.random().toString(36).substring(2, 9),
      ref_no: refNo.trim(),
      date: letterDate,
      language,
      font_size: normalizeFontSize(fontSize),
      recipient_name: recipientName.trim() || undefined,
      recipient_organization: recipientOrganization.trim() || undefined,
      recipient_address: recipientAddress.trim() || undefined,
      subject: subject.trim(),
      salutation: salutation.trim() || LETTER_SALUTATIONS[0][language],
      body: body.trim(),
      closing: closing.trim() || LETTER_CLOSINGS[0][language],
      created_at: existing?.created_at || nowISO,
      updated_at: nowISO,
    };

    if (editingId) {
      setLetters((prev) => prev.map((l) => (l.id === editingId ? record : l)));
      notifySuccess(`Official letter ${record.ref_no} updated.`);
    } else {
      setLetters((prev) => [record, ...prev]);
      notifySuccess(`Official letter ${record.ref_no} saved.`);
    }

    clearDraft("official_letter");
    setDraftRecovered(false);
    setModalOpen(false);
    if (andPrint) {
      setPrintingLetter(record);
    }
  };

  const handleUpdatePreviewFontSize = (letterId: string, nextSize: LetterFontSize) => {
    setLetters((prev) =>
      prev.map((l) =>
        l.id === letterId
          ? { ...l, font_size: nextSize, updated_at: new Date().toISOString() }
          : l
      )
    );
    setPrintingLetter((prev) =>
      prev && prev.id === letterId ? { ...prev, font_size: nextSize } : prev
    );
  };

  const filtered = useMemo(() => {
    const sorted = [...letters].sort(
      (a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)
    );
    if (!search.trim()) return sorted;
    const q = search.toLowerCase();
    return sorted.filter(
      (l) =>
        l.ref_no.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        (l.recipient_name || "").toLowerCase().includes(q) ||
        (l.recipient_organization || "").toLowerCase().includes(q) ||
        (l.recipient_address || "").toLowerCase().includes(q) ||
        l.body.toLowerCase().includes(q) ||
        l.date.includes(q)
    );
  }, [letters, search]);

  const metrics = useMemo(() => {
    const amCount = letters.filter((l) => l.language === "am").length;
    const enCount = letters.filter((l) => l.language === "en").length;
    return { total: letters.length, amCount, enCount };
  }, [letters]);

  const isAm = language === "am";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Official Letters"
        subtitle="Draft, save, and print formal Amharic & English official letterhead correspondence"
        actions={
          <Button
            onClick={handleOpenNew}
            className="bg-slate-900 hover:bg-black text-white font-bold"
          >
            + New Official Letter
          </Button>
        }
      />

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Total Official Letters
          </span>
          <p className="text-xl font-black text-foreground tabular-nums">
            {metrics.total}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold">
            Saved locally on this device
          </span>
        </div>

        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Amharic Letters (አማርኛ)
          </span>
          <p className="text-xl font-black text-foreground tabular-nums">
            {metrics.amCount}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold">
            Ref prefix: ፍብ
          </span>
        </div>

        <div className="fiseha-card p-4 space-y-1">
          <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            English Letters
          </span>
          <p className="text-xl font-black text-foreground tabular-nums">
            {metrics.enCount}
          </p>
          <span className="text-[10px] text-muted-foreground font-semibold">
            Ref prefix: FIB
          </span>
        </div>
      </div>

      {/* Search */}
      <div className="fiseha-card p-3.5">
        <input
          type="text"
          placeholder="Search ref no (ፍብ / FIB), recipient, organization, subject, date..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="fiseha-input h-9 text-xs"
        />
      </div>

      {/* Letters List */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No Official Letters Yet"
          description="Create formal Amharic or English official letters with automatic reference numbers, Ethiopian date formatting, and clean A4 letterhead printing."
          action={<Button onClick={handleOpenNew}>Create Official Letter</Button>}
        />
      ) : (
        <div className="fiseha-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-slate-50/70 text-[11px] uppercase text-muted-foreground font-semibold">
                  <th className="px-3 py-2.5 text-left">Ref No</th>
                  <th className="px-3 py-2.5 text-left">Date</th>
                  <th className="px-3 py-2.5 text-left">Language</th>
                  <th className="px-3 py-2.5 text-left">Recipient</th>
                  <th className="px-3 py-2.5 text-left">Subject</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filtered.map((letter) => {
                  const recipientPrimary =
                    letter.recipient_organization ||
                    letter.recipient_name ||
                    "—";
                  const recipientSecondary =
                    letter.recipient_organization && letter.recipient_name
                      ? letter.recipient_name
                      : letter.recipient_address;

                  return (
                    <tr key={letter.id} className="hover:bg-slate-50/70 transition">
                      <td className="px-3 py-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {letter.ref_no}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-semibold text-foreground">
                        {formatLetterDate(letter.date, letter.language)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-block px-2 py-0.5 rounded border border-slate-300 bg-slate-100 text-[10px] font-bold text-slate-800">
                          {letter.language === "am" ? "አማርኛ" : "English"}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-foreground">{recipientPrimary}</div>
                        {recipientSecondary && (
                          <span className="block text-[10px] text-muted-foreground">
                            {recipientSecondary}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        <div className="font-bold text-foreground truncate" title={letter.subject}>
                          {letter.subject}
                        </div>
                        <span className="block text-[10px] text-muted-foreground">
                          Font: {normalizeFontSize(letter.font_size)}px
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintingLetter(letter)}
                            className="px-2 py-1 rounded bg-slate-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
                          >
                            Print
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(letter)}
                            className="px-2 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteId(letter.id)}
                            className="px-2 py-1 rounded border border-border text-xs font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create / Edit Official Letter Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-4 bg-black/60">
          <div
            className="glass-popup w-full max-w-3xl my-auto max-h-[92vh] flex flex-col bg-white rounded border border-slate-400 text-foreground overflow-hidden"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-border bg-slate-50">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black">
                    {editingId ? "Edit Official Letter" : "New Official Letter"}
                  </h3>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-300 text-emerald-800 text-[10px] font-bold">
                    {draftRecovered ? "Draft Restored" : "Auto-Saved"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Official letterhead composer with Amharic / English formatting
                </p>
              </div>
              <div className="flex items-center gap-2">
                {/* Language Switcher */}
                <div
                  className="inline-flex rounded border border-slate-300 bg-white p-0.5"
                  role="group"
                  aria-label="Letter language"
                >
                  <button
                    type="button"
                    onClick={() => handleLanguageSwitch("am")}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                      language === "am"
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    አማርኛ (Amharic)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLanguageSwitch("en")}
                    className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                      language === "en"
                        ? "bg-slate-900 text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    English
                  </button>
                </div>

                <button
                  type="button"
                  onClick={closeLetterModal}
                  className="px-2.5 py-1 rounded border border-border text-xs font-bold text-foreground hover:bg-slate-100 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              {/* Ref No, Date, Font Size */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="fiseha-label">
                    {isAm ? "መ.ቁ (Ref No) *" : "Ref No *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder={isAm ? "ፍብ/001/019" : "FIB/001/019"}
                    className="fiseha-input font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="fiseha-label">
                    {isAm ? "ቀን (Date) *" : "Date *"}
                  </label>
                  <EthiopianDateInput value={letterDate} onChange={handleDateChange} compact />
                </div>
                <div>
                  <label className="fiseha-label">Font Size</label>
                  <select
                    value={fontSize}
                    onChange={(e) => setFontSize(normalizeFontSize(e.target.value))}
                    className="fiseha-input font-bold"
                  >
                    {LETTER_FONT_SIZE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Recipient Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="fiseha-label">
                    {isAm ? "ለ (Recipient Name / Contact)" : "To (Recipient Name / Contact)"}
                  </label>
                  <AutocompleteInput<SavedCustomerSuggestion>
                    placeholder="Type customer or contact name..."
                    value={recipientName}
                    onChange={setRecipientName}
                    items={savedCustomerSuggestions}
                    getPrimaryLabel={(c) => c.name}
                    getSearchText={(c) => `${c.name} ${c.phone} ${c.address}`}
                    getMetaChips={(c) => [
                      { label: "Phone", value: c.phone },
                      { label: "Address", value: c.address },
                    ]}
                    onSelect={applyCustomerSuggestion}
                    className="fiseha-input font-semibold"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Recipient Organization</label>
                  <input
                    type="text"
                    placeholder={isAm ? "የድርጅቱ ስም..." : "Organization / Company..."}
                    value={recipientOrganization}
                    onChange={(e) => setRecipientOrganization(e.target.value)}
                    className="fiseha-input"
                  />
                </div>
                <div>
                  <label className="fiseha-label">Recipient Address / Location</label>
                  <input
                    type="text"
                    placeholder={isAm ? "አድራሻ / ከተማ..." : "City / Sub-city / Location..."}
                    value={recipientAddress}
                    onChange={(e) => setRecipientAddress(e.target.value)}
                    className="fiseha-input"
                  />
                </div>
              </div>

              {/* Subject Line */}
              <div>
                <label className="fiseha-label">
                  {isAm ? "ጉዳዩ (Subject Line) *" : "Subject Line *"}
                </label>
                <input
                  type="text"
                  required
                  placeholder={isAm ? "የደብዳቤው ርዕስ / ጉዳይ..." : "Enter letter subject..."}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="fiseha-input font-bold"
                />
              </div>

              {/* Salutation & Closing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="fiseha-label">Salutation</label>
                  <select
                    value={salutation}
                    onChange={(e) => setSalutation(e.target.value)}
                    className="fiseha-input font-semibold"
                  >
                    {LETTER_SALUTATIONS.map((opt) => (
                      <option key={opt.en} value={opt[language]}>
                        {opt[language]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="fiseha-label">Closing Signoff</label>
                  <select
                    value={closing}
                    onChange={(e) => setClosing(e.target.value)}
                    className="fiseha-input font-semibold"
                  >
                    {LETTER_CLOSINGS.map((opt) => (
                      <option key={opt.en} value={opt[language]}>
                        {opt[language]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Letter Body Paragraphs */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="fiseha-label m-0">
                    Letter Body Paragraphs *
                  </label>
                  <span className="text-[10px] text-muted-foreground font-semibold">
                    Separate paragraphs with a blank line · Previewing {fontSize}px
                  </span>
                </div>
                <textarea
                  rows={15}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    isAm
                      ? "የደብዳቤውን ሙሉ ጽሑፍ እዚህ ይጻፉ...\n\nአዲስ አንቀጽ ለመጀመር አንድ ባዶ መስመር ይተዉ።"
                      : "Write the official letter body here...\n\nLeave a blank line between paragraphs."
                  }
                  className={`w-full rounded border border-slate-400 bg-white p-3 leading-relaxed text-slate-950 focus:border-slate-900 focus:outline-1 focus:outline-slate-900 ${LETTER_FONT_SIZE_CLASSES[fontSize]}`}
                />
              </div>
            </div>

            <div className="p-4 border-t border-border bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <Button variant="outline" type="button" onClick={closeLetterModal}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => saveLetter(false)}
                className="font-bold"
              >
                Save Letter
              </Button>
              <Button
                type="button"
                onClick={() => saveLetter(true)}
                className="bg-slate-900 hover:bg-black text-white font-bold"
              >
                Save &amp; Print
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Official Letter Modal */}
      {printingLetter && (
        <OfficialLetterModal
          letter={printingLetter}
          onUpdateFontSize={handleUpdatePreviewFontSize}
          onClose={() => setPrintingLetter(null)}
        />
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteId)}
        onOpenChange={(open) => !open && setDeleteId(null)}
        title="Delete Official Letter?"
        description="Are you sure you want to delete this saved official letter?"
        onConfirm={() => {
          if (deleteId) {
            setLetters((prev) => prev.filter((l) => l.id !== deleteId));
            notifySuccess("Official letter deleted.");
            setDeleteId(null);
          }
        }}
      />
    </div>
  );
}
