/**
 * The top bar's line icons (save, folder, folder tree, pencil, edit): inline SVG in currentColor,
 * so they need no icon font and follow the theme.
 */
import { UI } from '../ui/app/theme'

/** Minimal monochrome line icons (inline SVG → no font/emoji dependency). */
export function IconSave() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M8 4v5h6V4" />
      <rect x="8" y="13" width="8" height="7" />
    </svg>
  )
}
export function IconFolder() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 6.5h5l2 2h9V19H4z" />
    </svg>
  )
}
export function IconFolderTree() {
  // Plain folder outline — the project-folder viewer.
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3.5 6.5h5l2 2h10V18.5h-17z" />
    </svg>
  )
}
export function IconPencil() {
  // Two passes: a thick panel-coloured underlay knocks out just the pencil's silhouette
  // from the floppy behind it (so the disk draws right up to the pencil, trimmed only a
  // hair), then the pencil is stroked on top.
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20l1-4L17 4l3 3L8 19z" stroke={UI.panel} strokeWidth="6" />
      <path d="M4 20l1-4L17 4l3 3L8 19z" stroke="currentColor" strokeWidth="2.4" />
    </svg>
  )
}
/** Minimalist rename (pencil) icon for menu rows. */
export function IconEdit() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20l1-4L16 5l3 3L8 19z" />
      <path d="M14 7l3 3" />
    </svg>
  )
}
