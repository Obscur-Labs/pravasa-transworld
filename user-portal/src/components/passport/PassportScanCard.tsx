'use client';
import { useRef, useState, useCallback, useEffect, useId } from 'react';
import { Camera, Check, X, FileText, ScanLine, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { scanPassport } from '@/lib/api';
import { compressImage } from '@/lib/compressImage';
import { toast } from '@/components/ui/use-toast';

export const PASSPORT_FRONT_FIELDS = [
  'Passport No.', 'Surname', 'Given Name(s)', 'Nationality', 'Date of Birth',
  'Sex', 'Place of Birth', 'Place of Issue', 'Date of Issue', 'Date of Expiry',
];
export const PASSPORT_BACK_FIELDS = ['Father / Legal Guardian', 'Mother', 'Spouse', 'Address'];
export const PASSPORT_FIELDS = [...PASSPORT_FRONT_FIELDS, ...PASSPORT_BACK_FIELDS];

interface Props {
  requirementName: string;
  mode?: 'pair' | 'front' | 'back';
  /** Mark the sides that still need a photo. */
  missing?: boolean;
  onReading?: (reading: boolean) => void;
  frontFile: File | null;
  backFile: File | null;
  values: Record<string, string>;
  onFrontChange: (file: File | null) => void;
  onBackChange: (file: File | null) => void;
  onValuesChange: (values: Record<string, string>) => void;
}

interface SideProps {
  side: 'front' | 'back';
  file: File | null;
  preview: string | null;
  scanning: boolean;
  dragging: boolean;
  missing: boolean;
  onPick: () => void;
  onDrop: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: () => void;
  onClear: () => void;
  onRescan: () => void;
}

// ── Draggable + resizable floating image viewer ───────────────────────────────
const ZOOM_STEP = 0.25;
const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;

function ImageViewerModal({ src, title, onClose }: { src: string; title: string; onClose: () => void }) {
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [size, setSize] = useState({ w: 640, h: 480 });
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const dragging = useRef(false);
  const dragRef = useRef({ mx: 0, my: 0, px: 0, py: 0 });
  const resizing = useRef(false);
  const resizeRef = useRef({ mx: 0, my: 0, w: 0, h: 0 });
  const imgContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const w = Math.min(640, window.innerWidth - 24);
    setSize({ w, h: 480 });
    setPos({ x: (window.innerWidth - w) / 2, y: Math.max(12, window.innerHeight / 2 - 240) });
    setReady(true);
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (dragging.current) {
        setPos({
          x: Math.max(0, dragRef.current.px + e.clientX - dragRef.current.mx),
          y: Math.max(0, dragRef.current.py + e.clientY - dragRef.current.my),
        });
      }
      if (resizing.current) {
        setSize({
          w: Math.max(320, resizeRef.current.w + e.clientX - resizeRef.current.mx),
          h: Math.max(240, resizeRef.current.h + e.clientY - resizeRef.current.my),
        });
      }
    };
    const onUp = () => { dragging.current = false; resizing.current = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  // Scroll-wheel zoom on the image container
  useEffect(() => {
    const el = imgContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +(z - e.deltaY * 0.001).toFixed(3))));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ready]);

  const adjustZoom = (delta: number) =>
    setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round((z + delta) / ZOOM_STEP) * ZOOM_STEP)));

  if (!ready) return null;

  return (
    <div
      style={{ position: 'fixed', left: pos.x, top: pos.y, width: size.w, height: size.h, zIndex: 9999 }}
      className="rounded-xl shadow-2xl border border-slate-300/80 bg-white flex flex-col overflow-hidden select-none"
    >
      {/* Header, drag handle */}
      <div
        className="flex items-center justify-between bg-brand-950 pl-4 pr-1 flex-shrink-0 cursor-move text-white"
        onMouseDown={(e) => {
          dragging.current = true;
          dragRef.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y };
          e.preventDefault();
        }}
      >
        <b>{title}</b>
        <button type="button" onClick={onClose} onMouseDown={(e) => e.stopPropagation()} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-full hover:bg-white/15">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Zoom toolbar */}
      <div className="flex items-center gap-1.5 px-2 bg-brand-900 flex-shrink-0">
        <button
          onClick={() => adjustZoom(-ZOOM_STEP)}
          disabled={zoom <= ZOOM_MIN}
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-30 transition-colors"
        >
          <ZoomOut className="h-4 w-4" aria-label="Smaller" />
        </button>
        <span className="text-sm tabular-nums text-white w-12 text-center">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => adjustZoom(ZOOM_STEP)}
          disabled={zoom >= ZOOM_MAX}
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-30 transition-colors"
        >
          <ZoomIn className="h-4 w-4" aria-label="Bigger" />
        </button>
        <button
          onClick={() => setZoom(1)}
          disabled={zoom === 1}
          title="Reset zoom"
          className="w-11 h-11 rounded-full flex items-center justify-center text-white hover:bg-white/15 disabled:opacity-30 transition-colors"
        >
          <RotateCcw className="h-4 w-4" aria-hidden />
        </button>
      </div>

      {/* Image, scrollable when zoomed in */}
      <div
        ref={imgContainerRef}
        className="flex-1 overflow-auto bg-brand-950 flex items-center justify-center"
        style={{ cursor: zoom > 1 ? 'grab' : 'default' }}
      >
        <img
          src={src}
          alt={title}
          draggable={false}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
            transition: 'transform 0.1s ease',
            maxWidth: zoom <= 1 ? '100%' : 'none',
            maxHeight: zoom <= 1 ? '100%' : 'none',
          }}
        />
      </div>

      {/* Resize handle */}
      <div
        className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize flex items-end justify-end p-1"
        onMouseDown={(e) => {
          resizing.current = true;
          resizeRef.current = { mx: e.clientX, my: e.clientY, w: size.w, h: size.h };
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <svg width="10" height="10" viewBox="0 0 10 10">
          <line x1="2" y1="10" x2="10" y2="2" stroke="rgba(100,116,139,0.45)" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="6" y1="10" x2="10" y2="6" stroke="rgba(100,116,139,0.45)" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

function readPreview(file: File, set: (url: string | null) => void) {
  if (file.type.startsWith('image/')) {
    const r = new FileReader();
    r.onload = (e) => set(e.target?.result as string);
    r.readAsDataURL(file);
  } else set(null);
}

// ── Single-side card ──────────────────────────────────────────────────────────
function SideCard({ side, file, preview, scanning, dragging, missing, onPick, onDrop, onDragOver, onDragLeave, onClear, onRescan }: SideProps) {
  const [maximized, setMaximized] = useState(false);
  const title = side === 'front' ? 'Photo page' : 'Back page';
  const link = 'min-h-[44px] font-semibold underline underline-offset-4 disabled:opacity-50';

  return (
    <div data-missing={missing} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}>
      {maximized && preview && <ImageViewerModal src={preview} title={title} onClose={() => setMaximized(false)} />}
      <button type="button" onClick={onPick} disabled={scanning} aria-label={`${file ? 'Change' : 'Add'} a photo of the ${title.toLowerCase()}`}
        className={`relative flex aspect-[1.42] w-full items-center justify-center overflow-hidden rounded-[18px] border-2 text-left transition-colors ${
          file ? 'border-green-700 bg-white' : dragging ? 'border-brand-600 bg-brand-50' : missing ? 'border-dashed border-red-700 bg-red-50' : 'border-dashed border-slate-300 bg-slate-50 hover:border-brand-600'
        }`}>
        {preview ? <img src={preview} alt={`${title} you chose`} className="h-full w-full object-cover" /> : file ? (
          <span className="px-4 text-center"><FileText className="mx-auto h-8 w-8" aria-hidden /><b className="mt-2 block break-all">{file.name}</b></span>
        ) : (
          <span className="px-4 text-center">
            <Camera className="mx-auto h-9 w-9 text-brand-600" aria-hidden />
            <b className="mt-2 block text-lg">{title}</b>
            <span className="text-slate-500">{side === 'front' ? 'The page with your photo' : 'The page with the address'}</span>
          </span>
        )}
        {scanning && (
          <span className="absolute inset-0 flex items-center justify-center gap-2 bg-brand-950/70 text-lg font-bold text-white" role="status">
            <ScanLine className="h-6 w-6 animate-pulse" aria-hidden />Reading
          </span>
        )}
        {file && !scanning && <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-sm font-bold text-green-700"><Check className="h-4 w-4" aria-hidden />{title}</span>}
      </button>
      {file && (
        <div className="mt-1 flex flex-wrap gap-x-5">
          {preview && <button type="button" className={link} onClick={() => setMaximized(true)}>View</button>}
          <button type="button" className={link} onClick={onPick} disabled={scanning}>Change</button>
          {/* Only photos can be read, so only they get a second look. */}
          {preview && <button type="button" className={link} onClick={onRescan} disabled={scanning} title="Read this photo again if some details came out wrong">Scan again</button>}
          <button type="button" className={link} onClick={onClear} disabled={scanning}>Remove</button>
        </div>
      )}
    </div>
  );
}

export default function PassportScanCard({ requirementName, mode = 'pair', missing = false, onReading, frontFile, backFile, values, onFrontChange, onBackChange, onValuesChange }: Props) {
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backPreview, setBackPreview] = useState<string | null>(null);
  const [scanning, setScanning] = useState<'front' | 'back' | null>(null);
  const [dragging, setDragging] = useState<'front' | 'back' | null>(null);
  const id = useId();
  const frontRef = useRef<HTMLInputElement>(null);
  const backRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onReading?.(!!scanning);
    return () => onReading?.(false);
  }, [scanning, onReading]);

  // Regenerate preview when a file is already present (e.g. after tab switch remounts this component)
  useEffect(() => {
    if (frontFile) readPreview(frontFile, setFrontPreview);
    else setFrontPreview(null);
  }, [frontFile]);

  useEffect(() => {
    if (backFile) readPreview(backFile, setBackPreview);
    else setBackPreview(null);
  }, [backFile]);

  /**
   * Reads one side and fills its fields on top of `base`. A re-scan asks the server for a
   * more careful second reading, and only replaces the fields it actually read, so a
   * failed re-scan never wipes what the applicant already has or typed.
   */
  const scanSide = useCallback(async (side: 'front' | 'back', file: File, base: Record<string, string>, rescan: boolean) => {
    // Auto-fill is best-effort; when it can't help, say so rather than leaving the fields
    // silently empty.
    const fillManually = (title: string) =>
      toast({ title, description: `Please type the ${side === 'front' ? 'front page' : 'back page'} details below.` });

    if (!file.type.startsWith('image/')) {
      fillManually('PDFs are not read automatically');
      return;
    }

    setScanning(side);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('side', side);
      if (rescan) fd.append('rescan', 'true');
      const r = await scanPassport(fd);
      const found = Object.entries((r.data?.data?.fields || {}) as Record<string, string>).filter(([, v]) => v);
      if (!found.length) {
        fillManually(rescan ? 'Still could not read this photo' : 'We could not read this photo');
        return;
      }
      onValuesChange({ ...base, ...Object.fromEntries(found) });
      if (rescan) toast({ title: 'Passport read again', description: 'Please check the details below before continuing.' });
    } catch {
      fillManually('Auto-fill is unavailable right now');
    } finally {
      setScanning(null);
    }
  }, [onValuesChange]);

  const handleFile = useCallback(async (side: 'front' | 'back', picked: File) => {
    const file = await compressImage(picked);
    side === 'front' ? onFrontChange(file) : onBackChange(file);
    readPreview(file, side === 'front' ? setFrontPreview : setBackPreview);

    // Wipe fields for this side immediately so stale data from the old image disappears
    const sideFields = side === 'front' ? PASSPORT_FRONT_FIELDS : PASSPORT_BACK_FIELDS;
    const cleared = { ...values };
    sideFields.forEach((k) => { cleared[k] = ''; });
    onValuesChange(cleared);

    await scanSide(side, file, cleared, false);
  }, [values, onFrontChange, onBackChange, onValuesChange, scanSide]);

  const rescan = (side: 'front' | 'back') => {
    const file = side === 'front' ? frontFile : backFile;
    if (file && !scanning) scanSide(side, file, values, true);
  };

  const clear = (side: 'front' | 'back') => {
    side === 'front' ? (onFrontChange(null), setFrontPreview(null)) : (onBackChange(null), setBackPreview(null));
  };

  const setField = (key: string, val: string) => onValuesChange({ ...values, [key]: val });

  const LABELS: Record<string, string> = { 'Passport No.': 'Passport number', 'Given Name(s)': 'Given names', 'Father / Legal Guardian': 'Father or legal guardian' };
  const renderInput = (k: string) => {
    const shared = {
      id: `${id}-${k}`,
      value: values[k] || '',
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField(k, e.target.value),
      placeholder: scanning ? 'Reading' : 'Not found, please type it',
    };
    return (
      <div key={k} className={k === 'Address' ? 'sm:col-span-2' : ''}>
        <label htmlFor={shared.id} className="text-[15px] text-slate-500">{LABELS[k] || k}</label>
        {k === 'Address' ? <textarea {...shared} rows={2} className="mt-1 w-full resize-none rounded-[10px] border border-slate-300 px-3.5 py-3 font-semibold placeholder:font-normal" /> : <Input {...shared} className="mt-1 font-semibold placeholder:font-normal" />}
      </div>
    );
  };

  const details = [...(frontFile && mode !== 'back' ? PASSPORT_FRONT_FIELDS : []), ...(backFile && mode !== 'front' ? PASSPORT_BACK_FIELDS : [])];
  const sideCard = (side: 'front' | 'back', file: File | null, preview: string | null, input: React.RefObject<HTMLInputElement | null>) => (
    <SideCard
      side={side} file={file} preview={preview} scanning={scanning === side} dragging={dragging === side} missing={missing && !file}
      onPick={() => input.current?.click()}
      onDrop={(e) => { e.preventDefault(); setDragging(null); const f = e.dataTransfer.files[0]; if (f) handleFile(side, f); }}
      onDragOver={(e) => { e.preventDefault(); setDragging(side); }}
      onDragLeave={() => setDragging(null)}
      onClear={() => clear(side)}
      onRescan={() => rescan(side)}
    />
  );

  return (
    <div role="group" aria-label={requirementName}>
      <div className={`grid grid-cols-1 gap-4 ${mode === 'pair' ? 'sm:grid-cols-2' : 'sm:max-w-md'}`}>
        {mode !== 'back' && sideCard('front', frontFile, frontPreview, frontRef)}
        {mode !== 'front' && sideCard('back', backFile, backPreview, backRef)}
      </div>
      {details.length > 0 && (
        <div className="mt-5 rounded-[20px] border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-bold">We read this. Is it right?</h2>
          <p className="text-slate-500">It goes on the visa form exactly like this. Correct anything that is wrong.</p>
          <div className="mt-4 grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">{details.map(renderInput)}</div>
        </div>
      )}

      <input ref={frontRef} type="file" accept=".jpg,.jpeg,.png,.pdf" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile('front', f); e.target.value = ''; }} />
      <input ref={backRef} type="file" accept=".jpg,.jpeg,.png,.pdf" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile('back', f); e.target.value = ''; }} />
    </div>
  );
}
