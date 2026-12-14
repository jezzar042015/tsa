export interface NavItem {
  to: string
  label: string
  /** SVG path data (24×24, stroked). */
  icon: string
  /** Active only on an exact match (the dashboard). */
  exact?: boolean
  /** Shown in the phone tab bar. The design leaves Reports off phones. */
  mobile: boolean
}

// Icons follow the design canvas.
export const navItems: NavItem[] = [
  { to: '/', label: 'Dashboard', exact: true, mobile: true, icon: 'M4 12a8 8 0 1 0 8-8v8z' },
  {
    to: '/territories',
    label: 'Territories',
    mobile: true,
    icon: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
  },
  { to: '/coverage', label: 'Coverage', mobile: true, icon: 'M5 12l5 5L20 7' },
  {
    to: '/reports',
    label: 'Reports',
    mobile: false,
    icon: 'M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z',
  },
  {
    to: '/settings',
    label: 'Settings',
    mobile: true,
    icon: 'M4 7h10M18 7h2M4 17h4M12 17h8M18 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM12 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  },
]
