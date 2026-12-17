import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/projects' },
    {
      path: '/projects',
      name: 'projects',
      component: () => import('@/views/ProjectListView.vue'),
    },
    {
      path: '/projects/:id',
      name: 'workbench',
      component: () => import('@/views/WorkbenchView.vue'),
      props: true,
    },
    {
      path: '/docs/:slug',
      name: 'doc',
      component: () => import('@/views/DocView.vue'),
      meta: { standalone: true },
    },
  ],
})

export default router
