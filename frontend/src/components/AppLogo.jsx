/**
 * components/AppLogo.jsx — the launcher icon (hotel + OPS sign) as an
 * in-app logo, for the splash and PIN screens.
 */

import iconUrl from '../../resources/icon-foreground.svg';

export default function AppLogo({ size = 96 }) {
  return (
    <span className="app-logo" style={{ width: size, height: size }}>
      <img src={iconUrl} alt="" width={size} height={size} />
    </span>
  );
}
