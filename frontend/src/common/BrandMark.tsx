import SvgIcon, { type SvgIconProps } from '@mui/material/SvgIcon';

/** The corners of a detection box around a lens; also the favicon. */
export function BrandMark(props: SvgIconProps) {
  return (
    <SvgIcon viewBox="0 0 24 24" {...props}>
      <path
        d="M3 8.5V5a2 2 0 0 1 2-2h3.500M15.5 3H19a2 2 0 0 1 2 2v3.500M21 15.500V19a2 2 0 0 1-2 2h-3.500M8.5 21H5a2 2 0 0 1-2-2v-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="12" cy="12" r="3.6" />
    </SvgIcon>
  );
}
