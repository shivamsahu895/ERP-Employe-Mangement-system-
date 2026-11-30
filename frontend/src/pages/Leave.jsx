import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import api from '../api/client.js'
import { useAuth } from '../context/AuthContext.jsx'
import { PageHeader, Tabs } from '../components/ui.jsx'
import { P } from '../utils/permissions.js'
import MyLeave from './leave/MyLeave.jsx'
import LeaveApprovals from './leave/LeaveApprovals.jsx'
import LeaveCalendar from './leave/LeaveCalendar.jsx'
import LeaveTypes from './leave/LeaveTypes.jsx'

// Leave management page. Each tab is only shown to users with the right for it.
export default function Leave() {
  const { can } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [pending, setPending] = useState(0)

  const tabs = [
    { id: 'my', label: 'My leave', show: true },
    { id: 'calendar', label: 'Team calendar', show: true },
    { id: 'approvals', label: 'Approvals', show: can(P.LEAVE_APPROVE, P.LEAVE_MANAGE), count: pending },
    { id: 'types', label: 'Leave types', show: can(P.LEAVE_MANAGE) },
  ].filter((t) => t.show)

  const requested = searchParams.get('tab')
  const active = tabs.some((t) => t.id === requested) ? requested : 'my'
  const setTab = (id) => setSearchParams({ tab: id }, { replace: true })

  // Red counter on the "Approvals" tab.
  const canSeePending = can(P.LEAVE_APPROVE, P.LEAVE_MANAGE)
  const loadPending = useCallback(() => {
    if (canSeePending) api.get('/leave/requests', { params: { status: 'Pending' } }).then(({ data }) => setPending(data.length)).catch(() => {})
  }, [canSeePending])
  useEffect(loadPending, [loadPending])

  return (
    <>
      <PageHeader title="🌴 Leave management" />
      <Tabs tabs={tabs} active={active} onChange={setTab} />
      {active === 'my' && <MyLeave />}
      {active === 'calendar' && <LeaveCalendar />}
      {active === 'approvals' && <LeaveApprovals onChanged={loadPending} />}
      {active === 'types' && <LeaveTypes />}
    </>
  )
}
