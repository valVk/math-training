/**
 * Statistics and topic settings are for parents only; practice stays open to the child.
 * A signed-in parent opening the app (or the login page) goes straight to the statistics.
 */
export default defineNuxtRouteMiddleware((to) => {
  const { loggedIn } = useUserSession()
  if (to.path.startsWith('/admin') && !loggedIn.value) {
    return navigateTo({ path: '/parent/login', query: { redirect: to.fullPath } })
  }
  if ((to.path === '/' || to.path === '/parent/login') && loggedIn.value) {
    return navigateTo('/admin')
  }
})
