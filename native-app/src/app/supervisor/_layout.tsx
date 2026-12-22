import { useEffect } from 'react'
import { RoleStack } from '../../components/RoleLayout'
import { prepareScanner } from '../../lib/billScanner'

export default function Layout() {
  // Downloaded once by Google, while there's signal, so it's ready at the site.
  useEffect(() => prepareScanner(), [])
  return <RoleStack role="supervisor" />
}
