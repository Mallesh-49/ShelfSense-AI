import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  ReceiptText,
  ScanBarcode,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { addDaysInputDate, formatInr, getTodayInputDate } from '../lib/formatters.ts';
import { PANTRY_CATEGORIES, PANTRY_UNITS, STORAGE_LOCATIONS } from '../shared/constants.ts';

type InputMode = 'text' | 'barcode' | 'receipt' | 'photo';

interface ReviewItem {
  localId: string;
  selected: boolean;
  name: string;
  category: string;
  quantity: string;
  unit: string;
  purchasePriceInr: string;
  purchaseDate: string;
  expirationDate: string;
  storageLocation: string;
  notes: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement | HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
}

interface AdvancedGroceryInputProps {
  onItemsAdded: (message: string) => Promise<void> | void;
}

const MODE_TABS: Array<{ id: InputMode; label: string; icon: typeof Wand2 }> = [
  { id: 'text', label: 'Quick text', icon: Wand2 },
  { id: 'barcode', label: 'Barcode', icon: ScanBarcode },
  { id: 'receipt', label: 'Receipt OCR', icon: ReceiptText },
  { id: 'photo', label: 'Photo scan', icon: Camera },
];

function makeLocalId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeToReviewItem(
  raw: Omit<Partial<ReviewItem>, 'quantity' | 'purchasePriceInr' | 'notes'> & {
    quantity?: number | string;
    purchasePriceInr?: number | string;
    notes?: string | null;
  },
): ReviewItem {
  const safeCategory = PANTRY_CATEGORIES.includes(raw.category as (typeof PANTRY_CATEGORIES)[number])
    ? (raw.category as string)
    : 'Other';
  const safeUnit = PANTRY_UNITS.includes(raw.unit as (typeof PANTRY_UNITS)[number])
    ? (raw.unit as string)
    : 'pieces';
  const safeStorage = STORAGE_LOCATIONS.includes(raw.storageLocation as (typeof STORAGE_LOCATIONS)[number])
    ? (raw.storageLocation as string)
    : 'Pantry Shelf';
  return {
    localId: makeLocalId(),
    selected: true,
    name: String(raw.name ?? '').trim() || 'Grocery Item',
    category: safeCategory,
    quantity: String(raw.quantity ?? 1),
    unit: safeUnit,
    purchasePriceInr: String(raw.purchasePriceInr ?? 0),
    purchaseDate: raw.purchaseDate || getTodayInputDate(),
    expirationDate: raw.expirationDate || addDaysInputDate(7),
    storageLocation: safeStorage,
    notes: raw.notes ?? '',
  };
}

async function compressImageToBase64(file: File): Promise<{ base64: string; mimeType: 'image/jpeg'; previewUrl: string }> {
  const previewUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = previewUrl;
    });

    const maxSide = 1600;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxSide || height > maxSide) {
      if (width >= height) {
        height = Math.round((height * maxSide) / width);
        width = maxSide;
      } else {
        width = Math.round((width * maxSide) / height);
        height = maxSide;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, width);
    canvas.height = Math.max(1, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare image for upload.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
    const commaIdx = dataUrl.indexOf(',');
    const base64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    return { base64, mimeType: 'image/jpeg', previewUrl: dataUrl };
  } finally {
    URL.revokeObjectURL(previewUrl);
  }
}

export function AdvancedGroceryInput({ onItemsAdded }: AdvancedGroceryInputProps) {
  const [mode, setMode] = useState<InputMode>('text');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Mode-specific state
  const [nlText, setNlText] = useState('');
  const [barcodeInput, setBarcodeInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [receiptStore, setReceiptStore] = useState<string | null>(null);

  // Shared review & edit queue
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const switchMode = (next: InputMode) => {
    stopCamera();
    setMode(next);
    setError(null);
    setStatusNote(null);
    setPreviewUrl(null);
    setReceiptStore(null);
  };

  const appendReviewItems = (incoming: ReviewItem[]) => {
    setReviewItems((prev) => [...prev, ...incoming]);
  };

  // --- Mode 1: Natural Language ---
  const handleParseText = async (e: FormEvent) => {
    e.preventDefault();
    if (!nlText.trim()) return;
    try {
      setBusy(true);
      setError(null);
      setStatusNote(null);
      const res = await authFetch('/api/ai/parse-groceries', {
        method: 'POST',
        body: JSON.stringify({ text: nlText.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not parse grocery text.');
      }
      const parsed = Array.isArray(body.items) ? body.items : [];
      if (parsed.length === 0) {
        setStatusNote('No items were detected. Try including item names and quantities.');
        return;
      }
      appendReviewItems(parsed.map(normalizeToReviewItem));
      setNlText('');
      setStatusNote(`Parsed ${parsed.length} item${parsed.length === 1 ? '' : 's'}. Review and confirm below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Quick text parsing failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- Mode 2: Barcode ---
  const lookupCode = async (rawCode: string) => {
    const clean = rawCode.replace(/\D/g, '');
    if (clean.length < 8 || clean.length > 14) {
      setError('Enter an 8 to 14 digit EAN/UPC barcode.');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      setStatusNote(null);
      const res = await authFetch(`/api/barcode/${encodeURIComponent(clean)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Barcode lookup failed.');
      }
      if (body.found && body.item) {
        appendReviewItems([normalizeToReviewItem(body.item)]);
        setBarcodeInput('');
        setStatusNote(`Matched barcode ${clean}. Update price or expiry below before saving.`);
      } else {
        appendReviewItems([
          normalizeToReviewItem({
            name: '',
            category: 'Other',
            quantity: 1,
            unit: 'packets',
            purchasePriceInr: 0,
            expirationDate: addDaysInputDate(30),
            storageLocation: 'Pantry Shelf',
            notes: `Barcode: ${clean}`,
          }),
        ]);
        setStatusNote(`Barcode ${clean} wasn't found in Open Food Facts — fill in its name below to add it.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not look up barcode.');
    } finally {
      setBusy(false);
    }
  };

  const handleBarcodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    void lookupCode(barcodeInput);
  };

  const startLiveBarcodeCamera = async () => {
    setError(null);
    setStatusNote(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera access is not supported in this browser. Upload a barcode photo or enter digits manually.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      // Attach stream after video element renders
      window.setTimeout(() => {
        const videoEl = videoRef.current;
        if (!videoEl || !streamRef.current) return;
        videoEl.srcObject = streamRef.current;
        void videoEl.play().catch(() => {});

        const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
        if (DetectorCtor) {
          const detector = new DetectorCtor({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
          });
          scanTimerRef.current = window.setInterval(async () => {
            if (!videoRef.current || videoRef.current.readyState < 2) return;
            try {
              const detected = await detector.detect(videoRef.current);
              const raw = detected[0]?.rawValue?.replace(/\D/g, '');
              if (raw && raw.length >= 8 && raw.length <= 14) {
                stopCamera();
                setBarcodeInput(raw);
                void lookupCode(raw);
              }
            } catch {
              // Ignore transient frame detection errors
            }
          }, 450);
          setStatusNote('Point your camera at the barcode — it will detect automatically.');
        } else {
          setStatusNote('Camera ready. Center the barcode and tap "Capture & read".');
        }
      }, 60);
    } catch {
      stopCamera();
      setError('Camera permission was denied or unavailable. You can upload a barcode photo or type the digits.');
    }
  };

  const captureCameraFrameForBarcode = async () => {
    const videoEl = videoRef.current;
    if (!videoEl || videoEl.readyState < 2) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoEl.videoWidth || 1280;
    canvas.height = videoEl.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    stopCamera();
    await sendBarcodeImage(base64, 'image/jpeg', dataUrl);
  };

  const sendBarcodeImage = async (base64: string, mimeType: 'image/jpeg', preview: string) => {
    try {
      setBusy(true);
      setError(null);
      setPreviewUrl(preview);
      setStatusNote('Reading barcode and product label…');
      const res = await authFetch('/api/ai/read-barcode', {
        method: 'POST',
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not read barcode from image.');
      }
      if (body.found && body.item) {
        appendReviewItems([normalizeToReviewItem(body.item)]);
        setStatusNote(
          body.source === 'open_food_facts'
            ? `Scanned barcode ${body.barcode} via Open Food Facts. Review below before adding.`
            : 'Read product label details from your photo. Review below before adding.',
        );
      } else {
        setStatusNote('Could not read a barcode or product label. Try a sharper close-up or type the digits.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Barcode image scan failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- Shared image upload handler for Barcode photo, Receipt OCR, and Photo Scan ---
  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>, target: 'barcode' | 'receipt' | 'photo') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPEG, PNG, or WebP).');
      return;
    }

    try {
      setBusy(true);
      setError(null);
      setReceiptStore(null);
      const { base64, mimeType, previewUrl: resizedPreview } = await compressImageToBase64(file);

      if (target === 'barcode') {
        await sendBarcodeImage(base64, mimeType, resizedPreview);
        return;
      }

      setPreviewUrl(resizedPreview);
      const endpoint = target === 'receipt' ? '/api/ai/scan-receipt' : '/api/ai/recognize-image';
      setStatusNote(
        target === 'receipt'
          ? 'Scanning receipt line items and INR prices…'
          : 'Detecting groceries from your photo…',
      );

      const res = await authFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ imageBase64: base64, mimeType }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body.error || 'Could not process the uploaded image.');
      }

      const items = Array.isArray(body.items) ? body.items : [];
      if (target === 'receipt' && body.storeName) {
        setReceiptStore(String(body.storeName));
      }
      if (items.length === 0) {
        setStatusNote(
          target === 'receipt'
            ? 'No food items were found on this receipt. Try a flatter, well-lit photo.'
            : 'No groceries were clearly visible in this photo. Try a closer shot.',
        );
        return;
      }

      appendReviewItems(items.map(normalizeToReviewItem));
      setStatusNote(
        target === 'receipt'
          ? `Extracted ${items.length} item${items.length === 1 ? '' : 's'}${body.storeName ? ` from ${body.storeName}` : ''}. Review and confirm below.`
          : `Detected ${items.length} grocery item${items.length === 1 ? '' : 's'}. Adjust quantities or prices below before saving.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- Review queue helpers ---
  const updateRow = (localId: string, patch: Partial<ReviewItem>) => {
    setReviewItems((prev) => prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)));
  };

  const removeRow = (localId: string) => {
    setReviewItems((prev) => prev.filter((row) => row.localId !== localId));
  };

  const selectedRows = reviewItems.filter((r) => r.selected);
  const selectedTotal = selectedRows.reduce((sum, r) => {
    const val = Number(r.purchasePriceInr);
    return sum + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);

  const handleConfirmImport = async () => {
    if (selectedRows.length === 0) return;
    const missingName = selectedRows.find((r) => !r.name.trim());
    if (missingName) {
      setError('Every selected item needs a name before adding to your pantry.');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      let addedCount = 0;
      const failedIds = new Set<string>();
      let firstError: string | null = null;

      for (const row of selectedRows) {
        const payload = {
          name: row.name.trim(),
          category: row.category,
          quantity: Number(row.quantity) || 1,
          unit: row.unit,
          purchasePriceInr: row.purchasePriceInr.trim() === '' ? 0 : Number(row.purchasePriceInr),
          purchaseDate: row.purchaseDate || getTodayInputDate(),
          expirationDate: row.expirationDate || addDaysInputDate(7),
          storageLocation: row.storageLocation || 'Pantry Shelf',
          notes: row.notes.trim() || null,
        };
        const res = await authFetch('/api/items', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          addedCount += 1;
        } else {
          failedIds.add(row.localId);
          if (!firstError) {
            const body = await res.json().catch(() => ({}));
            firstError = body.error || `Could not add ${row.name}.`;
          }
        }
      }

      // Keep only unselected or failed rows in the queue
      setReviewItems((prev) => prev.filter((r) => !r.selected || failedIds.has(r.localId)));
      if (firstError) {
        setError(firstError);
      }
      if (addedCount > 0) {
        setStatusNote(null);
        await onItemsAdded(`Added ${addedCount} item${addedCount === 1 ? '' : 's'} to your pantry.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save selected items.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-[#E2E8E5] bg-white">
      {/* Mode selector header */}
      <div className="flex flex-col gap-3 border-b border-[#E2E8E5] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Smart grocery input</h2>
          <p className="text-xs text-slate-500">
            Add groceries from a sentence, barcode, bill photo, or kitchen snapshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Grocery input modes">
          {MODE_TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => switchMode(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                mode === id
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Mode content */}
      <div className="p-4">
        {mode === 'text' && (
          <form onSubmit={handleParseText} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 items-center gap-3 rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-2 min-w-0 focus-within:border-emerald-500 focus-within:bg-white">
              <Wand2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <input
                type="text"
                value={nlText}
                onChange={(e) => setNlText(e.target.value)}
                placeholder='e.g. "Bought 2 kg onions for ₹90, 1 litre milk, and 1 bunch coriander"'
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !nlText.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
              <span>{busy ? 'Parsing…' : 'Parse items'}</span>
            </button>
          </form>
        )}

        {mode === 'barcode' && (
          <div className="space-y-4">
            <form onSubmit={handleBarcodeSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-1 items-center gap-3 rounded-lg border border-[#E2E8E5] bg-[#F8FAF9] px-3 py-2 min-w-0 focus-within:border-emerald-500 focus-within:bg-white">
                <ScanBarcode className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <input
                  type="text"
                  inputMode="numeric"
                  value={barcodeInput}
                  onChange={(e) => setBarcodeInput(e.target.value)}
                  placeholder="Enter EAN / UPC barcode digits (e.g. 8901058852424)"
                  className="w-full bg-transparent font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={busy || !barcodeInput.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                  <span>Look up</span>
                </button>
                <button
                  type="button"
                  onClick={cameraActive ? stopCamera : startLiveBarcodeCamera}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{cameraActive ? 'Stop camera' : 'Scan with camera'}</span>
                </button>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8E5] bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload photo</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={(e) => void handleImageFile(e, 'barcode')}
                    disabled={busy}
                  />
                </label>
              </div>
            </form>

            {cameraActive && (
              <div className="overflow-hidden rounded-lg border border-[#E2E8E5] bg-slate-900">
                <div className="relative aspect-[16/9] max-h-72 w-full">
                  <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                </div>
                <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-xs text-slate-200">
                  <span>Align the barcode inside the frame</span>
                  <button
                    type="button"
                    onClick={() => void captureCameraFrameForBarcode()}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                  >
                    Capture &amp; read
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {(mode === 'receipt' || mode === 'photo') && (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <label className="flex flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-[#F8FAF9] px-5 py-6 text-center transition-colors hover:border-emerald-500 hover:bg-emerald-50/40">
              {busy ? (
                <Loader2 className="h-6 w-6 animate-spin text-emerald-600" aria-hidden="true" />
              ) : mode === 'receipt' ? (
                <ReceiptText className="h-6 w-6 text-emerald-600" aria-hidden="true" />
              ) : (
                <ImagePlus className="h-6 w-6 text-emerald-600" aria-hidden="true" />
              )}
              <span className="mt-2 text-sm font-medium text-slate-900">
                {busy
                  ? mode === 'receipt'
                    ? 'Reading receipt items…'
                    : 'Recognizing visible groceries…'
                  : mode === 'receipt'
                    ? 'Upload or snap a grocery receipt (DMart, BigBasket, Blinkit, kirana)'
                    : 'Upload or snap a photo of your groceries or fridge shelf'}
              </span>
              <span className="mt-1 text-xs text-slate-500">
                JPEG, PNG, or WebP · automatically resized before scanning
              </span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => void handleImageFile(e, mode)}
                disabled={busy}
              />
            </label>

            {previewUrl && (
              <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-lg border border-[#E2E8E5] bg-slate-100">
                <img
                  src={previewUrl}
                  alt={mode === 'receipt' ? 'Uploaded receipt preview' : 'Uploaded grocery photo preview'}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPreviewUrl(null)}
                  aria-label="Clear preview"
                  className="absolute right-1 top-1 rounded-full bg-slate-900/70 p-1 text-white hover:bg-slate-900"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>
        )}

        {statusNote && (
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            {statusNote}
            {receiptStore ? ` (Store: ${receiptStore})` : ''}
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
            {error}
          </div>
        )}
      </div>

      {/* Review & Confirm Queue */}
      {reviewItems.length > 0 && (
        <div className="border-t border-[#E2E8E5]">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAF9] px-4 py-2.5">
            <div className="flex items-center gap-3 text-xs">
              <span className="font-semibold text-slate-900">
                Review detected items ({reviewItems.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setReviewItems((prev) => prev.map((r) => ({ ...r, selected: selectedRows.length < prev.length })))
                }
                className="font-medium text-emerald-700 hover:text-emerald-800"
              >
                {selectedRows.length < reviewItems.length ? 'Select all' : 'Unselect all'}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setReviewItems([])}
              className="text-xs font-medium text-slate-500 hover:text-slate-800"
            >
              Clear list
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E2E8E5] text-[11px] font-medium text-slate-500">
                <tr>
                  <th className="w-9 px-3 py-2">
                    <span className="sr-only">Include</span>
                  </th>
                  <th className="px-2 py-2 min-w-[160px]">Item name</th>
                  <th className="px-2 py-2 min-w-[130px]">Category</th>
                  <th className="px-2 py-2 w-20">Qty</th>
                  <th className="px-2 py-2 w-24">Unit</th>
                  <th className="px-2 py-2 w-24">Price (₹)</th>
                  <th className="px-2 py-2 min-w-[130px]">Storage</th>
                  <th className="px-2 py-2 min-w-[130px]">Expiry</th>
                  <th className="w-10 px-2 py-2">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8E5]">
                {reviewItems.map((row) => (
                  <tr key={row.localId} className={row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-60'}>
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateRow(row.localId, { selected: e.target.checked })}
                        aria-label={`Select ${row.name || 'item'}`}
                        className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateRow(row.localId, { name: e.target.value })}
                        placeholder="Item name"
                        className="w-full rounded border border-[#E2E8E5] px-2 py-1 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={row.category}
                        onChange={(e) => updateRow(row.localId, { category: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] bg-white px-2 py-1 text-xs focus:border-emerald-500 focus:outline-none"
                      >
                        {PANTRY_CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={row.quantity}
                        onChange={(e) => updateRow(row.localId, { quantity: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] px-2 py-1 font-mono text-xs tabular-nums focus:border-emerald-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={row.unit}
                        onChange={(e) => updateRow(row.localId, { unit: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] bg-white px-2 py-1 text-xs focus:border-emerald-500 focus:outline-none"
                      >
                        {PANTRY_UNITS.map((u) => (
                          <option key={u} value={u}>{u}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={row.purchasePriceInr}
                        onChange={(e) => updateRow(row.localId, { purchasePriceInr: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] px-2 py-1 font-mono text-xs tabular-nums focus:border-emerald-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2">
                      <select
                        value={row.storageLocation}
                        onChange={(e) => updateRow(row.localId, { storageLocation: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] bg-white px-2 py-1 text-xs focus:border-emerald-500 focus:outline-none"
                      >
                        {STORAGE_LOCATIONS.map((loc) => (
                          <option key={loc} value={loc}>{loc}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-2">
                      <input
                        type="date"
                        value={row.expirationDate}
                        onChange={(e) => updateRow(row.localId, { expirationDate: e.target.value })}
                        className="w-full rounded border border-[#E2E8E5] px-2 py-1 text-xs focus:border-emerald-500 focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => removeRow(row.localId)}
                        aria-label={`Remove ${row.name || 'row'}`}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8E5] bg-[#F8FAF9] px-4 py-3">
            <p className="text-xs text-slate-600">
              {selectedRows.length} selected · Estimated total{' '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatInr(selectedTotal)}
              </span>
            </p>
            <button
              type="button"
              disabled={saving || selectedRows.length === 0}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {saving
                  ? 'Adding…'
                  : `Add ${selectedRows.length} item${selectedRows.length === 1 ? '' : 's'} to pantry`}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
