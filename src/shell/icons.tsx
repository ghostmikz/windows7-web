import type { ReactNode } from 'react';
import { extOf, type FSNode } from '../fs/fs';
import { getApp } from '../system/registry';
import folderPng from '../assets/icons/folder.png';
import textFilePng from '../assets/icons/text-file.png';
import genericFilePng from '../assets/icons/generic-file.png';
import pictureFilePng from '../assets/icons/picture-file.png';
import recycleEmptyPng from '../assets/icons/recycle-empty.png';
import recycleFullPng from '../assets/icons/recycle-full.png';

function RasterIcon({ src, size }: { src: string; size: number }) {
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      draggable={false}
      style={{ display: 'block', objectFit: 'contain' }}
    />
  );
}

export function FolderIcon({ size }: { size: number }) {
  return <RasterIcon src={folderPng} size={size} />;
}

export function TextFileIcon({ size }: { size: number }) {
  return <RasterIcon src={textFilePng} size={size} />;
}

export function GenericFileIcon({ size }: { size: number }) {
  return <RasterIcon src={genericFilePng} size={size} />;
}

export function PictureFileIcon({ size }: { size: number }) {
  return <RasterIcon src={pictureFilePng} size={size} />;
}

export function RecycleBinIcon({ size, full }: { size: number; full: boolean }) {
  return <RasterIcon src={full ? recycleFullPng : recycleEmptyPng} size={size} />;
}

export function ShortcutBadge() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14">
      <rect x="0.5" y="0.5" width="13" height="13" rx="2" fill="#fff" stroke="#9aa7b5" />
      <path
        d="M4 10 L4 7.2 C4 5.4 5.4 4 7.2 4 L8.4 4 M8.4 4 L6.4 2.4 M8.4 4 L6.4 5.8"
        fill="none"
        stroke="#2860c8"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'gif', 'bmp']);

/** Icon for an FS node; .lnk shortcuts render their target app's icon. */
export function iconForNode(node: FSNode, size: number): ReactNode {
  if (node.type === 'folder') return <FolderIcon size={size} />;
  const ext = extOf(node.name);
  if (ext === 'lnk') {
    const app = getApp(node.content ?? '');
    if (app) return app.icon(size);
    return <GenericFileIcon size={size} />;
  }
  if (ext === 'txt') return <TextFileIcon size={size} />;
  if (IMAGE_EXTS.has(ext)) return <PictureFileIcon size={size} />;
  return <GenericFileIcon size={size} />;
}
