import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { DreamclerkLogo } from './DreamclerkLogo';

export type BuilderImageStyle =
  | 'editorial-poster'
  | 'dark-spotlight'
  | 'white-blueprint'
  | 'bw-orange-photo'
  | 'bold-quote'
  | 'bento-grid'
  | 'step-playbook'
  | 'newspaper-brief';

export type BuilderAspectRatio = '4:3' | '1:1' | '16:9';

export type BuilderVisualMotif =
  | 'growth-bars'
  | 'workflow-nodes'
  | 'terminal-code'
  | 'target-rings'
  | 'step-ladder';

export type BuilderLogoStyle = 'orbital-full' | 'orbital-mark' | 'custom';

export interface BrandPosterSpec {
  kicker: string;
  headline: string;
  accentPhrase: string;
  statValue: string;
  statLabel: string;
  showStat?: boolean;
  takeaways: string[];
  motif: BuilderVisualMotif;
  footerUrl: string;
  ctaText?: string;
  logoStyle?: BuilderLogoStyle;
  customLogoDataUrl?: string;
  attachmentImageDataUrl?: string;
  attachmentCaption?: string;
}

export interface LinkedInPostBuilderProps {
  selectedBlog: {
    slug: string;
    title: string;
    excerpt?: string;
    meta_description?: string;
    liveUrl?: string;
  } | null;
  imageStyle: BuilderImageStyle;
  aspectRatio: BuilderAspectRatio;
  customPrompt: string;
  spec: BrandPosterSpec;
  generatedImageUrl: string;
  standaloneHtml: string;
  generatingImage: boolean;
  renderingPoster: boolean;
  imageError: string;
  onChangeImageStyle: (style: BuilderImageStyle) => void;
  onChangeAspectRatio: (ar: BuilderAspectRatio) => void;
  onChangeCustomPrompt: (prompt: string) => void;
  onChangeSpec: (next: BrandPosterSpec) => void;
  onGenerateAiPoster: () => Promise<boolean>;
  onRenderPosterFromSpec: (
    overrideSpec?: BrandPosterSpec,
    overrideStyle?: BuilderImageStyle,
    overrideAspect?: BuilderAspectRatio
  ) => Promise<boolean>;
  onAttachStandaloneImage: (dataUrl: string) => void;
  onRemoveImage: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, detail?: string) => void;
}

const IMAGE_STYLE_OPTIONS: Array<{
  id: BuilderImageStyle;
  label: string;
  tag: string;
  hint: string;
}> = [
  {
    id: 'editorial-poster',
    label: 'Swiss Grid',
    tag: 'DARK',
    hint: 'Carbon black grid, Dreamclerk orange spine, numbered strips & right card',
  },
  {
    id: 'dark-spotlight',
    label: 'Hero Metric',
    tag: 'STAT',
    hint: 'Dramatic giant orange hero stat on top + 3-column horizontal takeaway bar',
  },
  {
    id: 'white-blueprint',
    label: 'White Blueprint',
    tag: 'LIGHT',
    hint: 'Crisp pure white Swiss blueprint with hard black offset shadow cards',
  },
  {
    id: 'bw-orange-photo',
    label: 'Orange Split',
    tag: '50/50',
    hint: 'Bold 50% Dreamclerk orange magazine cover + 50% carbon black breakdown',
  },
  {
    id: 'bold-quote',
    label: 'Statement Card',
    tag: 'VIRAL',
    hint: 'Ultra-minimal high-impact founder statement with orange corner brackets',
  },
  {
    id: 'bento-grid',
    label: 'Bento Deck',
    tag: '4-TILE',
    hint: 'Asymmetric 4-tile Bento layout mixing white, orange, and black cards',
  },
  {
    id: 'step-playbook',
    label: '3-Step Playbook',
    tag: 'STEPS',
    hint: 'Dark top banner + 3 alternating White / Black / Orange step columns',
  },
  {
    id: 'newspaper-brief',
    label: 'Front Page',
    tag: 'PRESS',
    hint: 'Editorial newspaper masthead on white with double black rules & brief columns',
  },
];

const DesignPreviewThumb: React.FC<{ styleId: BuilderImageStyle }> = ({ styleId }) => {
  switch (styleId) {
    case 'editorial-poster':
      return (
        <div className="w-full h-11 rounded bg-[#0a0a0a] border border-black/20 p-1.5 flex gap-1.5 overflow-hidden relative">
          <div className="w-0.5 h-full bg-[#fc5d15] shrink-0" />
          <div className="flex-1 flex flex-col justify-between">
            <div className="space-y-0.5">
              <div className="h-1.5 w-4/5 bg-white rounded-xs" />
              <div className="h-1.5 w-3/5 bg-[#fc5d15] rounded-xs" />
            </div>
            <div className="space-y-0.5">
              <div className="h-1 w-full bg-neutral-700 rounded-xs" />
              <div className="h-1 w-5/6 bg-neutral-700 rounded-xs" />
            </div>
          </div>
          <div className="w-7 h-full bg-neutral-900 border border-[#fc5d15]/60 rounded-xs flex flex-col justify-between p-0.5">
            <div className="h-2.5 w-full bg-[#fc5d15] rounded-xs" />
            <div className="h-3 w-full bg-neutral-800 rounded-xs" />
          </div>
        </div>
      );
    case 'dark-spotlight':
      return (
        <div className="w-full h-11 rounded bg-[#0a0a0a] border border-black/20 p-1.5 flex flex-col justify-between overflow-hidden">
          <div className="flex items-center justify-between gap-1">
            <div className="h-3 w-8 bg-[#fc5d15] rounded-xs" />
            <div className="h-3 w-6 bg-neutral-800 border border-neutral-700 rounded-xs" />
          </div>
          <div className="h-1.5 w-3/4 bg-white rounded-xs" />
          <div className="grid grid-cols-3 gap-1">
            <div className="h-2 bg-neutral-800 border-t border-[#fc5d15] rounded-xs" />
            <div className="h-2 bg-neutral-800 border-t border-[#fc5d15] rounded-xs" />
            <div className="h-2 bg-neutral-800 border-t border-[#fc5d15] rounded-xs" />
          </div>
        </div>
      );
    case 'white-blueprint':
      return (
        <div className="w-full h-11 rounded bg-white border border-neutral-300 p-1.5 flex flex-col justify-between overflow-hidden">
          <div className="flex gap-1.5 flex-1">
            <div className="flex-1 space-y-1">
              <div className="h-1.5 w-5/6 bg-[#0a0a0a] rounded-xs" />
              <div className="h-1.5 w-3/5 bg-[#fc5d15] rounded-xs" />
              <div className="h-2 w-full bg-neutral-100 border border-[#0a0a0a] rounded-xs" />
            </div>
            <div className="w-7 bg-[#0a0a0a] rounded-xs p-0.5 flex flex-col justify-between">
              <div className="h-2 w-full bg-[#fc5d15] rounded-xs" />
              <div className="h-2 w-full bg-neutral-700 rounded-xs" />
            </div>
          </div>
          <div className="h-1.5 w-full bg-[#0a0a0a] rounded-xs mt-1" />
        </div>
      );
    case 'bw-orange-photo':
      return (
        <div className="w-full h-11 rounded border border-black/20 flex overflow-hidden">
          <div className="w-1/2 bg-[#fc5d15] p-1.5 flex flex-col justify-between">
            <div className="h-1.5 w-6 bg-white rounded-xs" />
            <div className="space-y-0.5">
              <div className="h-1.5 w-full bg-white rounded-xs" />
              <div className="h-1.5 w-3/4 bg-[#0a0a0a] rounded-xs" />
            </div>
          </div>
          <div className="w-1/2 bg-[#0a0a0a] p-1.5 flex flex-col justify-between">
            <div className="h-3.5 w-full bg-neutral-800 border border-neutral-700 rounded-xs" />
            <div className="space-y-0.5">
              <div className="h-1 w-full bg-neutral-600 rounded-xs" />
              <div className="h-1 w-4/5 bg-[#fc5d15] rounded-xs" />
            </div>
          </div>
        </div>
      );
    case 'bold-quote':
      return (
        <div className="w-full h-11 rounded bg-[#0a0a0a] border border-black/20 p-1.5 flex flex-col justify-between relative overflow-hidden">
          <div className="flex items-center justify-between">
            <span className="text-[10px] leading-none font-black text-[#fc5d15]">“</span>
            <div className="h-1 w-4 bg-[#fc5d15]" />
          </div>
          <div className="space-y-0.5 px-1">
            <div className="h-2 w-11/12 bg-white rounded-xs mx-auto" />
            <div className="h-2 w-3/5 bg-[#fc5d15] rounded-xs mx-auto" />
          </div>
          <div className="flex justify-between items-center">
            <div className="h-1 w-6 bg-white/80 rounded-xs" />
            <div className="h-1.5 w-7 bg-[#fc5d15] rounded-xs" />
          </div>
        </div>
      );
    case 'bento-grid':
      return (
        <div className="w-full h-11 rounded bg-[#0a0a0a] border border-black/20 p-1 grid grid-cols-3 grid-rows-2 gap-1 overflow-hidden">
          <div className="col-span-2 bg-white rounded-xs p-0.5 flex flex-col justify-center gap-0.5">
            <div className="h-1 w-4/5 bg-[#0a0a0a] rounded-xs" />
            <div className="h-1 w-1/2 bg-[#fc5d15] rounded-xs" />
          </div>
          <div className="bg-[#fc5d15] rounded-xs flex items-center justify-center">
            <div className="h-2 w-3 bg-white rounded-xs" />
          </div>
          <div className="col-span-2 bg-neutral-900 border border-neutral-700 rounded-xs p-0.5 space-y-0.5">
            <div className="h-0.5 w-5/6 bg-neutral-400" />
            <div className="h-0.5 w-3/4 bg-neutral-500" />
          </div>
          <div className="bg-neutral-900 border border-[#fc5d15] rounded-xs" />
        </div>
      );
    case 'step-playbook':
      return (
        <div className="w-full h-11 rounded bg-[#0a0a0a] border border-black/20 p-1 flex flex-col gap-1 overflow-hidden">
          <div className="h-3 bg-neutral-900 rounded-xs px-1 flex items-center justify-between">
            <div className="h-1.5 w-2/3 bg-white rounded-xs" />
            <div className="h-1.5 w-4 bg-[#fc5d15] rounded-xs" />
          </div>
          <div className="flex-1 grid grid-cols-3 gap-1">
            <div className="bg-white rounded-xs p-0.5">
              <div className="h-1 w-3 bg-[#fc5d15] rounded-xs" />
            </div>
            <div className="bg-neutral-800 border border-neutral-600 rounded-xs p-0.5">
              <div className="h-1 w-3 bg-[#fc5d15] rounded-xs" />
            </div>
            <div className="bg-[#fc5d15] rounded-xs p-0.5">
              <div className="h-1 w-3 bg-[#0a0a0a] rounded-xs" />
            </div>
          </div>
        </div>
      );
    case 'newspaper-brief':
      return (
        <div className="w-full h-11 rounded bg-white border border-neutral-300 p-1 flex flex-col gap-0.5 overflow-hidden">
          <div className="border-b border-[#0a0a0a] pb-0.5 flex items-center justify-center gap-1">
            <div className="h-1 w-3 bg-[#fc5d15]" />
            <div className="h-1.5 w-8 bg-[#0a0a0a]" />
            <div className="h-1 w-3 bg-[#fc5d15]" />
          </div>
          <div className="h-1.5 w-11/12 bg-[#0a0a0a] mx-auto rounded-xs" />
          <div className="flex-1 grid grid-cols-2 gap-1 pt-0.5">
            <div className="bg-[#0a0a0a] rounded-xs border-b-2 border-[#fc5d15]" />
            <div className="space-y-0.5 border-l border-neutral-300 pl-1">
              <div className="h-0.5 w-full bg-neutral-700" />
              <div className="h-0.5 w-4/5 bg-neutral-500" />
              <div className="h-0.5 w-full bg-[#fc5d15]" />
            </div>
          </div>
        </div>
      );
  }
};

const ASPECT_OPTIONS: Array<{ id: BuilderAspectRatio; label: string }> = [
  { id: '4:3', label: '4:3 Feed' },
  { id: '1:1', label: '1:1 Square' },
  { id: '16:9', label: '16:9 Wide' },
];

const MOTIF_OPTIONS: Array<{ id: BuilderVisualMotif; label: string }> = [
  { id: 'growth-bars', label: 'Growth Bars' },
  { id: 'workflow-nodes', label: 'Workflow Nodes' },
  { id: 'terminal-code', label: 'Code Terminal' },
  { id: 'target-rings', label: 'Target Rings' },
  { id: 'step-ladder', label: 'Step Ladder' },
];

export const LinkedInPostBuilder: React.FC<LinkedInPostBuilderProps> = ({
  selectedBlog,
  imageStyle,
  aspectRatio,
  customPrompt,
  spec,
  generatedImageUrl,
  standaloneHtml,
  generatingImage,
  renderingPoster,
  imageError,
  onChangeImageStyle,
  onChangeAspectRatio,
  onChangeCustomPrompt,
  onChangeSpec,
  onGenerateAiPoster,
  onRenderPosterFromSpec,
  onAttachStandaloneImage,
  onRemoveImage,
  onNotify,
}) => {
  const [builderTab, setBuilderTab] = useState<'preview' | 'props' | 'attachments'>('preview');
  const [copiedHtml, setCopiedHtml] = useState(false);

  const busy = generatingImage || renderingPoster;

  const updateSpecField = <K extends keyof BrandPosterSpec>(key: K, value: BrandPosterSpec[K]) => {
    onChangeSpec({ ...spec, [key]: value });
  };

  const updateTakeaway = (index: number, value: string) => {
    const next = [...(spec.takeaways || ['', '', ''])];
    while (next.length < 3) next.push('');
    next[index] = value;
    onChangeSpec({ ...spec, takeaways: next });
  };

  const readImageFile = (file: File, maxMb: number, onLoad: (dataUrl: string) => void) => {
    if (!/^image\/(png|jpeg|jpg|webp|gif|svg\+xml)$/i.test(file.type)) {
      onNotify('error', 'Unsupported file type', 'Please upload a PNG, JPEG, WebP, or SVG image.');
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      onNotify('error', 'Image too large', `Please choose an image under ${maxMb} MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result) onLoad(result);
    };
    reader.readAsDataURL(file);
  };

  const stripSolidBackgroundToTransparent = (dataUrl: string): Promise<string> => {
    if (!dataUrl || dataUrl.startsWith('data:image/svg+xml')) {
      return Promise.resolve(dataUrl);
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h || w * h > 4_000_000) {
            resolve(dataUrl);
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, w, h);
          const data = imageData.data;

          // Check corner pixels — if already transparent, keep original untouched
          const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
          const transparentCorners = corners.filter((i) => data[i + 3] < 20).length;
          if (transparentCorners >= 2) {
            resolve(dataUrl);
            return;
          }

          // Sample top-left corner color as candidate solid background (white or solid color)
          const bgR = data[0];
          const bgG = data[1];
          const bgB = data[2];
          const colorDist = (idx: number) =>
            Math.abs(data[idx] - bgR) + Math.abs(data[idx + 1] - bgG) + Math.abs(data[idx + 2] - bgB);

          // Only flood-fill if at least 3 corners share the same uniform background color
          const matchingCorners = corners.filter((i) => colorDist(i) < 35).length;
          if (matchingCorners < 3) {
            resolve(dataUrl);
            return;
          }

          const visited = new Uint8Array(w * h);
          const queue = new Int32Array(w * h);
          let head = 0;
          let tail = 0;

          const enqueue = (x: number, y: number) => {
            const p = y * w + x;
            if (visited[p]) return;
            const idx = p * 4;
            if (colorDist(idx) <= 48) {
              visited[p] = 1;
              queue[tail++] = p;
            }
          };

          for (let x = 0; x < w; x++) {
            enqueue(x, 0);
            enqueue(x, h - 1);
          }
          for (let y = 0; y < h; y++) {
            enqueue(0, y);
            enqueue(w - 1, y);
          }

          while (head < tail) {
            const p = queue[head++];
            const idx = p * 4;
            const d = colorDist(idx);
            data[idx + 3] = d < 28 ? 0 : Math.min(data[idx + 3], Math.round(((d - 28) / 20) * 140));
            const x = p % w;
            const y = (p - x) / w;
            if (x > 0) enqueue(x - 1, y);
            if (x + 1 < w) enqueue(x + 1, y);
            if (y > 0) enqueue(x, y - 1);
            if (y + 1 < h) enqueue(x, y + 1);
          }

          ctx.putImageData(imageData, 0, 0);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  };

  const handleUploadCustomLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readImageFile(file, 4, (rawDataUrl) => {
      void stripSolidBackgroundToTransparent(rawDataUrl).then((transparentLogoUrl) => {
        const nextSpec: BrandPosterSpec = {
          ...spec,
          logoStyle: 'custom',
          customLogoDataUrl: transparentLogoUrl,
        };
        onChangeSpec(nextSpec);
        void onRenderPosterFromSpec(nextSpec);
        onNotify('success', 'Transparent custom logo attached & rendered onto poster');
      });
    });
  };

  const handleUploadPosterAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readImageFile(file, 6, (dataUrl) => {
      const nextSpec: BrandPosterSpec = {
        ...spec,
        attachmentImageDataUrl: dataUrl,
        attachmentCaption: spec.attachmentCaption || 'DREAMCLERK PREVIEW',
      };
      onChangeSpec(nextSpec);
      void onRenderPosterFromSpec(nextSpec);
      onNotify('success', 'Image attachment embedded inside poster');
    });
  };

  const handleUploadStandaloneFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readImageFile(file, 8, (dataUrl) => {
      onAttachStandaloneImage(dataUrl);
      onNotify('success', 'Standalone image attached directly to LinkedIn post');
    });
  };

  const handleDownloadPng = () => {
    if (!generatedImageUrl) return;
    const a = document.createElement('a');
    a.href = generatedImageUrl;
    a.download = `dreamclerk-linkedin-${selectedBlog?.slug || 'post'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadHtml = () => {
    if (!standaloneHtml) {
      onNotify('info', 'Render the poster first to export HTML');
      return;
    }
    const blob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dreamclerk-post-${selectedBlog?.slug || 'visual'}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('success', 'Downloaded standalone HTML post package');
  };

  const handleCopyHtml = async () => {
    if (!standaloneHtml) return;
    try {
      await navigator.clipboard.writeText(standaloneHtml);
      setCopiedHtml(true);
      onNotify('success', 'Copied HTML post markup to clipboard');
      setTimeout(() => setCopiedHtml(false), 1800);
    } catch {
      onNotify('error', 'Could not copy HTML to clipboard');
    }
  };

  const takeaways = [
    spec.takeaways?.[0] || '',
    spec.takeaways?.[1] || '',
    spec.takeaways?.[2] || '',
  ];

  const activeAttachmentCount =
    (spec.attachmentImageDataUrl ? 1 : 0) + (spec.logoStyle === 'custom' && spec.customLogoDataUrl ? 1 : 0);

  const handleShuffleDesign = () => {
    const otherStyles = IMAGE_STYLE_OPTIONS.filter((opt) => opt.id !== imageStyle);
    const nextStyle = otherStyles[Math.floor(Math.random() * otherStyles.length)]?.id || 'bento-grid';
    const otherMotifs = MOTIF_OPTIONS.filter((m) => m.id !== spec.motif);
    const nextMotif = otherMotifs[Math.floor(Math.random() * otherMotifs.length)]?.id || spec.motif;
    const nextSpec: BrandPosterSpec = { ...spec, motif: nextMotif };
    onChangeImageStyle(nextStyle);
    onChangeSpec(nextSpec);
    void onRenderPosterFromSpec(nextSpec, nextStyle, aspectRatio);
  };

  return (
    <div className="border border-neutral-200 rounded-xl p-4 bg-[#faf9f7] space-y-3.5">
      {/* Studio Header with Authentic Dreamclerk Orbital Logo */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 flex-wrap">
          <DreamclerkLogo
            variant="full"
            theme="light"
            height={24}
            customLogoUrl={spec.logoStyle === 'custom' ? spec.customLogoDataUrl : undefined}
          />
          <div>
            <div className="text-xs font-bold text-neutral-950">
              HTML Post Builder &amp; Brand Creative Studio
            </div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-neutral-600 mt-0.5">
              <span
                className="w-2.5 h-2.5 rounded-xs bg-[#fc5d15] border border-black/15 inline-block"
                title="Dreamclerk Orange #FC5D15"
              />
              <span
                className="w-2.5 h-2.5 rounded-xs bg-white border border-black/25 inline-block"
                title="Pure White #FFFFFF"
              />
              <span
                className="w-2.5 h-2.5 rounded-xs bg-[#0a0a0a] border border-black/25 inline-block"
                title="Carbon Black #0A0A0A"
              />
              <span>Orange · White · Black · PNG + HTML Export</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleShuffleDesign}
            disabled={busy}
            title="Switch to a fresh random Dreamclerk layout & motif"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-200 hover:border-[#fc5d15] hover:bg-orange-50/40 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5 text-[#fc5d15]" />
            Shuffle Design
          </button>
          <button
            type="button"
            onClick={() => void onRenderPosterFromSpec()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-900 bg-white border border-neutral-200 hover:bg-neutral-100 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {renderingPoster ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#fc5d15]" />
            )}
            Render PNG
          </button>
          <button
            type="button"
            onClick={() => void onGenerateAiPoster()}
            disabled={busy || (!selectedBlog && !customPrompt.trim())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            {generatingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#fc5d15]" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-[#fc5d15]" />
            )}
            {generatingImage ? 'AI Designing…' : 'AI Design from Blog'}
          </button>
        </div>
      </div>

      {/* 8 Distinct Architectural Designs Grid + Aspect Ratio Controls */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-semibold text-neutral-700">
            8 Distinct Poster Architectures{' '}
            <span className="font-normal text-neutral-500">
              (click any design to re-render instantly)
            </span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-white border border-neutral-200 rounded-lg">
            {ASPECT_OPTIONS.map((ar) => (
              <button
                key={ar.id}
                type="button"
                onClick={() => {
                  onChangeAspectRatio(ar.id);
                  void onRenderPosterFromSpec(spec, imageStyle, ar.id);
                }}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  aspectRatio === ar.id
                    ? 'bg-[#fc5d15] text-white'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                {ar.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {IMAGE_STYLE_OPTIONS.map((opt) => {
            const active = imageStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  onChangeImageStyle(opt.id);
                  void onRenderPosterFromSpec(spec, opt.id, aspectRatio);
                }}
                title={opt.hint}
                className={`group p-1.5 rounded-lg border text-left transition-all disabled:opacity-60 ${
                  active
                    ? 'border-[#fc5d15] bg-white ring-2 ring-[#fc5d15]/20 shadow-xs'
                    : 'border-neutral-200 bg-white/80 hover:border-neutral-400 hover:bg-white'
                }`}
              >
                <DesignPreviewThumb styleId={opt.id} />
                <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5">
                  <span
                    className={`text-[11px] font-bold truncate ${
                      active ? 'text-[#fc5d15]' : 'text-neutral-900'
                    }`}
                  >
                    {opt.label}
                  </span>
                  <span
                    className={`text-[9px] font-mono font-bold px-1 py-0.2 rounded ${
                      active
                        ? 'bg-[#fc5d15] text-white'
                        : 'bg-neutral-100 text-neutral-600 group-hover:bg-neutral-200'
                    }`}
                  >
                    {opt.tag}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Builder Mode Tabs: Preview & Export / Edit Props / Logos & Attachments */}
      <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-2 flex-wrap">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setBuilderTab('preview')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              builderTab === 'preview'
                ? 'bg-[#0a0a0a] text-white'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Preview &amp; Export
          </button>
          <button
            type="button"
            onClick={() => setBuilderTab('props')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              builderTab === 'props'
                ? 'bg-[#0a0a0a] text-white'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Edit Props
          </button>
          <button
            type="button"
            onClick={() => setBuilderTab('attachments')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              builderTab === 'attachments'
                ? 'bg-[#0a0a0a] text-white'
                : 'text-neutral-600 hover:bg-neutral-200/70'
            }`}
          >
            <Paperclip className="w-3.5 h-3.5" />
            Logos &amp; Attachments
            {activeAttachmentCount > 0 && (
              <span className="ml-0.5 px-1.5 py-0.2 rounded bg-[#fc5d15] text-white text-[10px] font-mono">
                {activeAttachmentCount}
              </span>
            )}
          </button>
        </div>

        <input
          type="text"
          value={customPrompt}
          onChange={(e) => onChangeCustomPrompt(e.target.value)}
          placeholder="Optional AI art/copy direction…"
          className="flex-1 min-w-[180px] max-w-xs px-2.5 py-1 text-xs bg-white text-neutral-900 border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
        />
      </div>

      {/* Inline Error Banner */}
      {imageError && !busy && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <div className="space-y-0.5">
              <div className="font-semibold text-red-900">Brand poster could not be rendered</div>
              <div className="text-red-800/90 leading-relaxed">{imageError}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onRenderPosterFromSpec()}
            className="shrink-0 px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-200 text-red-800 hover:bg-red-100 rounded-md"
          >
            Retry
          </button>
        </div>
      )}

      {/* TAB 1: PREVIEW & EXPORT */}
      {builderTab === 'preview' && (
        <div className="space-y-2.5">
          {busy && !generatedImageUrl && (
            <div className="h-52 rounded-lg border border-dashed border-[#fc5d15]/50 bg-[#0a0a0a] text-white flex flex-col items-center justify-center gap-2 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-[#fc5d15]" />
              <span>Rendering Dreamclerk Orbital Brand Poster ({aspectRatio})…</span>
            </div>
          )}

          {!busy && !generatedImageUrl && (
            <div className="h-44 rounded-lg border border-dashed border-neutral-300 bg-white flex flex-col items-center justify-center gap-2.5 text-center px-4">
              <DreamclerkLogo variant="full" theme="light" height={28} />
              <div className="text-xs text-neutral-600 max-w-md">
                Click <strong>AI Design from Blog</strong> to auto-fill props from the selected Dreamclerk blog, or click <strong>Render PNG</strong> to build from your custom props &amp; attachments.
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onGenerateAiPoster()}
                  disabled={!selectedBlog && !customPrompt.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#fc5d15] hover:bg-[#e5500d] rounded-lg disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Design Poster
                </button>
                <button
                  type="button"
                  onClick={() => void onRenderPosterFromSpec()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-neutral-900 bg-neutral-100 hover:bg-neutral-200 rounded-lg"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Quick Render
                </button>
              </div>
            </div>
          )}

          {generatedImageUrl && (
            <div className="relative rounded-lg overflow-hidden border border-neutral-200 bg-[#0a0a0a]">
              {busy && (
                <div className="absolute inset-0 bg-black/55 z-10 flex items-center justify-center gap-2 text-xs text-white font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin text-[#fc5d15]" />
                  Updating poster…
                </div>
              )}
              <img
                src={generatedImageUrl}
                alt={spec.headline || selectedBlog?.title || 'Dreamclerk LinkedIn Brand Poster'}
                referrerPolicy="no-referrer"
                className="w-full max-h-80 object-contain mx-auto bg-[#0a0a0a]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white border-t border-neutral-200 text-[11px]">
                <span className="text-neutral-600 font-medium">
                  Attached to LinkedIn post ({aspectRatio} · Dreamclerk Orbital Logo)
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={handleDownloadPng}
                    className="inline-flex items-center gap-1 px-2 py-1 font-semibold text-neutral-800 hover:bg-neutral-100 rounded border border-neutral-200"
                  >
                    <Download className="w-3 h-3" />
                    PNG
                  </button>
                  {standaloneHtml && (
                    <>
                      <button
                        type="button"
                        onClick={handleDownloadHtml}
                        className="inline-flex items-center gap-1 px-2 py-1 font-semibold text-neutral-800 hover:bg-neutral-100 rounded border border-neutral-200"
                      >
                        <FileCode2 className="w-3 h-3 text-[#fc5d15]" />
                        HTML
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyHtml()}
                        className="inline-flex items-center gap-1 px-2 py-1 font-semibold text-neutral-800 hover:bg-neutral-100 rounded border border-neutral-200"
                      >
                        {copiedHtml ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Code2 className="w-3 h-3" />
                        )}
                        {copiedHtml ? 'Copied' : 'Copy HTML'}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={onRemoveImage}
                    className="inline-flex items-center gap-1 px-2 py-1 font-semibold text-red-700 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3 h-3" />
                    Remove
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: EDIT PROPS */}
      {builderTab === 'props' && (
        <div className="bg-white border border-neutral-200 rounded-lg p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Kicker Tag (Top Badge)
              </label>
              <input
                type="text"
                value={spec.kicker}
                onChange={(e) => updateSpecField('kicker', e.target.value)}
                placeholder="INTERNSHIP PLAYBOOK"
                className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Orange Accent Phrase (Exact Words from Headline)
              </label>
              <input
                type="text"
                value={spec.accentPhrase}
                onChange={(e) => updateSpecField('accentPhrase', e.target.value)}
                placeholder="Proof of Work"
                className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
              Poster Headline
            </label>
            <input
              type="text"
              value={spec.headline}
              onChange={(e) => updateSpecField('headline', e.target.value)}
              placeholder="Why Proof of Work Beats Every Resume Template"
              className="w-full px-2.5 py-1.5 text-xs font-semibold border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-semibold text-neutral-700">
              3 Scannable Takeaway Cards
            </label>
            {takeaways.map((val, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-7 h-7 rounded bg-[#fc5d15] text-white text-[11px] font-mono font-bold flex items-center justify-center shrink-0">
                  0{idx + 1}
                </span>
                <input
                  type="text"
                  value={val}
                  onChange={(e) => updateTakeaway(idx, e.target.value)}
                  placeholder={`Takeaway #${idx + 1} from this Dreamclerk blog…`}
                  className="flex-1 px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-neutral-100">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-neutral-700">Stat Callout</label>
                <label className="inline-flex items-center gap-1 text-[11px] text-neutral-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spec.showStat !== false}
                    onChange={(e) => updateSpecField('showStat', e.target.checked)}
                    className="accent-[#fc5d15]"
                  />
                  Show
                </label>
              </div>
              <input
                type="text"
                value={spec.statValue}
                disabled={spec.showStat === false}
                onChange={(e) => updateSpecField('statValue', e.target.value)}
                placeholder="3.4X"
                className="w-full px-2.5 py-1.5 text-xs font-bold border border-neutral-200 rounded-md disabled:opacity-50 focus:outline-none focus:border-[#fc5d15]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Stat Label
              </label>
              <input
                type="text"
                value={spec.statLabel}
                disabled={spec.showStat === false}
                onChange={(e) => updateSpecField('statLabel', e.target.value)}
                placeholder="More interview callbacks"
                className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md disabled:opacity-50 focus:outline-none focus:border-[#fc5d15]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Vector Graphic Prop
              </label>
              <select
                value={spec.motif}
                onChange={(e) => updateSpecField('motif', e.target.value as BuilderVisualMotif)}
                className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md bg-white focus:outline-none focus:border-[#fc5d15]"
              >
                {MOTIF_OPTIONS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                Footer Blog URL
              </label>
              <input
                type="text"
                value={spec.footerUrl}
                onChange={(e) => updateSpecField('footerUrl', e.target.value)}
                placeholder="dreamclerk.com/blog/..."
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                CTA Button Label
              </label>
              <input
                type="text"
                value={spec.ctaText || 'READ FULL GUIDE'}
                onChange={(e) => updateSpecField('ctaText', e.target.value)}
                placeholder="READ FULL GUIDE"
                className="w-full px-2.5 py-1.5 text-xs border border-neutral-200 rounded-md focus:outline-none focus:border-[#fc5d15]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={async () => {
                const ok = await onRenderPosterFromSpec(spec, imageStyle, aspectRatio);
                if (ok) {
                  setBuilderTab('preview');
                  onNotify('success', 'Poster props applied & PNG re-rendered');
                }
              }}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-[#fc5d15] hover:bg-[#e5500d] rounded-lg disabled:opacity-50"
            >
              {renderingPoster ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Apply Props &amp; Render PNG
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: LOGOS & ATTACHMENTS */}
      {builderTab === 'attachments' && (
        <div className="bg-white border border-neutral-200 rounded-lg p-3.5 space-y-4">
          {/* Logo Attachment Block */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-xs font-bold text-neutral-950">
                  Transparent Adaptive Dreamclerk Logo
                </div>
                <div className="text-[11px] text-neutral-500">
                  100% transparent with zero background box—adapts automatically to White, Black, and Orange designs. Uploaded PNG/JPG logos auto-strip solid backgrounds.
                </div>
              </div>
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-900 bg-neutral-100 hover:bg-neutral-200 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#fc5d15]" />
                Upload Custom Logo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleUploadCustomLogo}
                  className="hidden"
                />
              </label>
            </div>

            {/* Live 3-Background Adaptive Transparency Preview */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-neutral-200 bg-white px-2.5 py-2 flex flex-col items-center justify-center gap-1">
                <DreamclerkLogo
                  variant={spec.logoStyle === 'orbital-mark' ? 'mark' : 'full'}
                  theme="light"
                  height={22}
                  customLogoUrl={spec.logoStyle === 'custom' ? spec.customLogoDataUrl : undefined}
                />
                <span className="text-[10px] font-mono text-neutral-500">On White</span>
              </div>
              <div className="rounded-lg border border-neutral-800 bg-[#0a0a0a] px-2.5 py-2 flex flex-col items-center justify-center gap-1">
                <DreamclerkLogo
                  variant={spec.logoStyle === 'orbital-mark' ? 'mark' : 'full'}
                  theme="dark"
                  height={22}
                  customLogoUrl={spec.logoStyle === 'custom' ? spec.customLogoDataUrl : undefined}
                />
                <span className="text-[10px] font-mono text-neutral-400">On Black</span>
              </div>
              <div className="rounded-lg border border-[#e04e0c] bg-[#fc5d15] px-2.5 py-2 flex flex-col items-center justify-center gap-1">
                <DreamclerkLogo
                  variant={spec.logoStyle === 'orbital-mark' ? 'mark' : 'full'}
                  theme="orange"
                  height={22}
                  customLogoUrl={spec.logoStyle === 'custom' ? spec.customLogoDataUrl : undefined}
                />
                <span className="text-[10px] font-mono text-white/90">On Orange</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextSpec: BrandPosterSpec = { ...spec, logoStyle: 'orbital-full' };
                  onChangeSpec(nextSpec);
                  void onRenderPosterFromSpec(nextSpec);
                }}
                className={`p-2.5 rounded-lg border text-left flex flex-col items-start gap-1.5 transition-colors ${
                  (spec.logoStyle || 'orbital-full') === 'orbital-full'
                    ? 'border-[#fc5d15] bg-orange-50/40'
                    : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <DreamclerkLogo variant="full" theme="light" height={24} />
                <span className="text-[11px] font-semibold text-neutral-700">
                  Orbital Full (dc | dreamclerk)
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextSpec: BrandPosterSpec = { ...spec, logoStyle: 'orbital-mark' };
                  onChangeSpec(nextSpec);
                  void onRenderPosterFromSpec(nextSpec);
                }}
                className={`p-2.5 rounded-lg border text-left flex flex-col items-start gap-1.5 transition-colors ${
                  spec.logoStyle === 'orbital-mark'
                    ? 'border-[#fc5d15] bg-orange-50/40'
                    : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <DreamclerkLogo variant="mark" theme="light" height={24} />
                <span className="text-[11px] font-semibold text-neutral-700">
                  Orbital Mark Only (dc)
                </span>
              </button>

              <div
                className={`p-2.5 rounded-lg border text-left flex flex-col justify-between gap-1.5 ${
                  spec.logoStyle === 'custom' && spec.customLogoDataUrl
                    ? 'border-[#fc5d15] bg-orange-50/40'
                    : 'border-dashed border-neutral-200 bg-neutral-50/70'
                }`}
              >
                {spec.customLogoDataUrl ? (
                  <>
                    <img
                      src={spec.customLogoDataUrl}
                      alt="Custom uploaded logo"
                      referrerPolicy="no-referrer"
                      className="h-6 w-auto object-contain"
                    />
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-neutral-700">Custom Logo</span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextSpec: BrandPosterSpec = {
                            ...spec,
                            logoStyle: 'orbital-full',
                            customLogoDataUrl: undefined,
                          };
                          onChangeSpec(nextSpec);
                          void onRenderPosterFromSpec(nextSpec);
                        }}
                        className="text-[11px] font-semibold text-red-600 hover:underline"
                      >
                        Reset
                      </button>
                    </div>
                  </>
                ) : (
                  <span className="text-[11px] text-neutral-500">
                    No custom logo file uploaded yet (using vector Orbital Logo).
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Media Attachment Inside Poster */}
          <div className="pt-3 border-t border-neutral-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <div className="text-xs font-bold text-neutral-950">
                  Poster Visual Attachment (Screenshot / Product Visual / Photo)
                </div>
                <div className="text-[11px] text-neutral-500">
                  Embeds cleanly inside the poster’s right feature card in place of the vector motif.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#0a0a0a] hover:bg-neutral-800 rounded-lg cursor-pointer">
                  <Paperclip className="w-3.5 h-3.5 text-[#fc5d15]" />
                  Embed in Poster
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadPosterAttachment}
                    className="hidden"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-neutral-800 bg-neutral-100 hover:bg-neutral-200 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Raw Standalone
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadStandaloneFile}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {spec.attachmentImageDataUrl ? (
              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-neutral-200 bg-neutral-50">
                <img
                  src={spec.attachmentImageDataUrl}
                  alt="Embedded poster attachment"
                  referrerPolicy="no-referrer"
                  className="w-16 h-12 rounded object-cover border border-neutral-200 bg-black shrink-0"
                />
                <div className="flex-1 min-w-0 space-y-1">
                  <input
                    type="text"
                    value={spec.attachmentCaption || ''}
                    onChange={(e) => updateSpecField('attachmentCaption', e.target.value)}
                    placeholder="Optional caption badge on attached image…"
                    className="w-full px-2 py-1 text-xs bg-white border border-neutral-200 rounded focus:outline-none focus:border-[#fc5d15]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void onRenderPosterFromSpec(spec)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#fc5d15] rounded hover:bg-[#e5500d]"
                >
                  Update
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextSpec: BrandPosterSpec = {
                      ...spec,
                      attachmentImageDataUrl: undefined,
                      attachmentCaption: undefined,
                    };
                    onChangeSpec(nextSpec);
                    void onRenderPosterFromSpec(nextSpec);
                  }}
                  className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                  title="Remove attachment"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <div className="text-[11px] text-neutral-500 bg-neutral-50 border border-dashed border-neutral-200 rounded-lg px-3 py-2">
                Currently displaying the <strong>{spec.motif}</strong> Dreamclerk vector prop. Attach any screenshot or image above to embed it directly into the poster PNG &amp; HTML.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
