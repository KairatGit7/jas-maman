export const workspaceSections = ['home', 'documents', 'support', 'lesson', 'lesson-start', 'development', 'personal', 'settings'] as const
export type WorkspaceSection = typeof workspaceSections[number]

export function workspaceUrl(section: WorkspaceSection, detail?: Record<string, string>) {
  const params = new URLSearchParams(section === 'home' ? {} : { section })
  for (const [key, value] of Object.entries(detail ?? {})) params.set(key, value)
  return '/dashboard' + (params.size ? '?' + params.toString() : '')
}
