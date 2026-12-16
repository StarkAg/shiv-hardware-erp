import { useEffect, useState } from 'react'
import { BUILD_ID, CURRENT_VERSION } from '../lib/appUpdate'

/**
 * The version to show in the app. In the desktop apps (Panel, Counter) it is the
 * installed app's own version, from Electron: the screens come from the website
 * and carry the website's version, which says nothing about what is installed,
 * and the installed version is what decides, for one, which card an old app
 * prints. Elsewhere (a browser, a phone) it is the screens' version.
 */
export function useAppVersion(): string {
  const [installed, setInstalled] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    window.shivDesktop?.getUpdateState?.()
      .then((s) => { if (live && s?.version) setInstalled(s.version) })
      .catch(() => { /* the screens' version stays */ })
    return () => { live = false }
  }, [])
  return installed ?? CURRENT_VERSION
}

/** "v0.1.23", with the screens' build on hover. */
export default function AppVersion({ className = '' }: { className?: string }) {
  const version = useAppVersion()
  return (
    <span className={className} title={BUILD_ID ? `Screens built ${BUILD_ID}` : undefined}>
      v{version}
    </span>
  )
}
