import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => import('@/features/dashboard/DashboardPage.vue'),
      meta: { title: 'Dashboard' },
    },
    {
      path: '/territories',
      name: 'territories',
      component: () => import('@/features/territories/TerritoriesPage.vue'),
      meta: { title: 'Territories' },
    },
    {
      path: '/territories/:id',
      name: 'territory',
      component: () => import('@/features/territories/TerritoryDetailPage.vue'),
      props: true,
      meta: { title: 'Territory' },
    },
    {
      path: '/coverage',
      name: 'coverage',
      component: () => import('@/features/coverage/CoveragePage.vue'),
      meta: { title: 'Coverage' },
    },
    {
      path: '/reports',
      name: 'reports',
      component: () => import('@/features/reports/ReportsPage.vue'),
      meta: { title: 'Reports' },
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/features/settings/SettingsPage.vue'),
      meta: { title: 'Settings' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/app/NotFoundPage.vue'),
      meta: { title: 'Not found' },
    },
  ],
  scrollBehavior(to, from, saved) {
    if (saved) return saved
    if (to.hash) return { el: to.hash }
    // Query-only changes (list filters) keep the scroll position.
    if (to.path === from.path) return false
    return { top: 0 }
  },
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  document.title = title ? `${title} · TSA` : 'TSA'
})

export default router
