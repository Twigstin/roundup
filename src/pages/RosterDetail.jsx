import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom'
import { getStudentsByClassList, buildRecordSignature, createStudent, deleteStudent, deleteStudents, bulkCreateStudents, updateStudent, BULK_CHUNK_SIZE } from '../api/index'
import ConfirmModal from '../components/ConfirmModal'
import Spinner from '../components/Spinner'
import { RosterDetailSkeleton } from '../components/Skeleton'
import { supabase } from '../api/supabase'
import * as XLSX from 'xlsx'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import { faChevronLeft, faPenToSquare, faSearch, faFileImport, faXmark, faTrashCan, faListCheck, faCheck } from '@fortawesome/free-solid-svg-icons'
import posthog from 'posthog-js'
import Tour from '../components/Tour'
import RowMenu from '../components/RowMenu'
import { notify } from '../lib/notify'
import { haptic } from '../lib/haptic'

const isValidRegNumber = (reg) => {
  if (!reg || reg.toString().trim() === '' || reg === '-') return false
  const val = reg.toString().trim()
  const futoPattern = /^\d{10,12}$/
  const otherUniPattern = /^(?:PG\/)?[A-Z0-9]{2,4}[\/\-\.]?[A-Z0-9]{2,4}[\/\-\.]?[A-Z0-9]{2,4}[\/\-\.]?\d{3,6}$/i
  const unnSerialPattern = /^\d{2}\/\d{3,6}$/  // e.g. 23/4530 — YY/serial style
  return futoPattern.test(val) || otherUniPattern.test(val) || unnSerialPattern.test(val)
}

const isValidSerial = (serial) => {
  if (!serial || serial.toString().trim() === '') return true // absent is fine
  return /^\d+$/.test(serial.toString().trim())
}

function RosterDetail() {
  const { id } = useParams()
  const { state } = useLocation()
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(true)
  const [name, setName] = useState('')
  const [regNumber, setRegNumber] = useState('')
  const [serialNumber, setSerialNumber] = useState('')
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState('serial')
  const [classListName, setClassListName] = useState('')
  const fileInputRef = useRef(null)
  const [importing, setImporting] = useState(false)
  const [showImportWarning, setShowImportWarning] = useState(false)
  const [pendingFile, setPendingFile] = useState(null)
  const [showDeleteWarning, setShowDeleteWarning] = useState(false)
  const [studentToDelete, setStudentToDelete] = useState(null)
  const [addingStudent, setAddingStudent] = useState(false)
  const [removingStudent, setRemovingStudent] = useState(false)
  const incompleteStudents = students.filter(s => !isValidRegNumber(s.reg_number))
  const [editingStudentId, setEditingStudentId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editReg, setEditReg] = useState('')
  const [editSerial, setEditSerial] = useState('')
  const [savingStudent, setSavingStudent] = useState(false)
  const [editError, setEditError] = useState('')
  const [showIncompleteOnly, setShowIncompleteOnly] = useState(false)
  const [bannerDismissed, setBannerDismissed] = useState(
    () => sessionStorage.getItem(`incomplete_dismissed_${id}`) === 'true'
  )
  const [showAddStudentModal, setShowAddStudentModal] = useState(false)
  const [onboardingActive, setOnboardingActive] = useState(false)
  const [showStudentsOnboardingBanner, setShowStudentsOnboardingBanner] = useState(false)

  // Selection mode
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [showBulkDeleteWarning, setShowBulkDeleteWarning] = useState(false)
  const [bulkDeleting, setBulkDeleting] = useState(false)

  const cameFromOnboarding = state?.from === '/' && onboardingActive
  const backTo = cameFromOnboarding ? '/' : (state?.from || '/roster')
  const backLabel = cameFromOnboarding ? 'Back to setup' : (state?.fromLabel || 'Class lists')
  const cameFromReroute = !!state?.from

  const channelId = useRef(`${Date.now()}-${Math.random()}`)

  const navigate = useNavigate()

  const rosterDetailTourSteps = [
    { selector: '.add-students-section', title: 'Import your class list', text: 'Fastest way to add everyone at once — upload a CSV or Excel file.' },
    { selector: '.students-add-btn-manual', title: 'Add one student', text: 'Prefer adding students one at a time? Tap here for a quick single addition.' },
    { selector: '#input-wrapper', title: 'Search students', text: 'Quickly find any student by name, reg number, or serial.' }
  ]

  const continueBannerTourSteps = [
    { selector: '.roster-update-banner', title: 'Ready to continue?', text: 'Once you\'re done here, tap "Yes, continue" to head back and finish setting up Roundup.' }
  ]

  const emptyRerouteTourSteps = [
    { selector: '.student-upload-ctn', title: 'Your class list is empty', text: 'Import a spreadsheet with your whole class, or add students one at a time below.' }
  ]

  useEffect(() => {
    if (students.length > 0) {
      localStorage.setItem('roundup_ever_added_students', 'true')
    }
  }, [students.length])

  useEffect(() => {
    if (
      !loading &&
      students.length === 0 &&
      localStorage.getItem('roundup_tour_roster_detail') &&
      !localStorage.getItem('roundup_ever_added_students')
    ) {
      localStorage.removeItem('roundup_tour_empty_reroute')
    }
  }, [loading, students.length])

  useEffect(() => {
    const checkOnboarding = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      const complete = session?.user?.user_metadata?.onboarding_complete || false
      setOnboardingActive(!complete)
    }
    checkOnboarding()
  }, [])

  // The "Yes, continue" banner exists to send people back to the setup guide, so it only
  // makes sense when they actually arrived from it (cameFromOnboarding), not on every visit
  // while onboarding happens to be incomplete.
  useEffect(() => {
    if (!cameFromOnboarding || students.length === 0) {
      setShowStudentsOnboardingBanner(false)
      return
    }
    const currentSig = buildRecordSignature(students, ['id', 'name', 'reg_number'])
    const dismissedSig = sessionStorage.getItem('onboarding_dismissed_students_sig')
    setShowStudentsOnboardingBanner(currentSig !== dismissedSig)
  }, [students, cameFromOnboarding])

  useEffect(() => {
    if (!error) return
    const timer = setTimeout(() => setError(''), 4000)
    return () => clearTimeout(timer)
  }, [error])

  useEffect(() => {
    if (students.length === 0 && !loading) {
      localStorage.removeItem('roundup_tour_empty_reroute')
    }
  }, [students.length, loading])

  useEffect(() => {
    if (showIncompleteOnly && incompleteStudents.length === 0) {
      setShowIncompleteOnly(false)
    }
  }, [incompleteStudents, showIncompleteOnly])

  // Lets CSS hide page-level floating UI (scroll fab) while selecting.
  // Layout renders <Outlet /> twice (desktop + mobile), so only the instance
  // that is actually in selection mode touches the class.
  useEffect(() => {
    if (!selectionMode) return
    document.body.classList.add('selection-mode')
    return () => document.body.classList.remove('selection-mode')
  }, [selectionMode])

  // Drop selected ids whose students disappeared (realtime DELETE, other device, etc.)
  useEffect(() => {
    setSelectedIds(prev => {
      if (prev.size === 0) return prev
      const live = new Set(students.map(s => s.id))
      const next = new Set([...prev].filter(sid => live.has(sid)))
      return next.size === prev.size ? prev : next
    })
  }, [students])

  // Nothing left to select, so leave selection mode
  useEffect(() => {
    if (selectionMode && students.length === 0) {
      setSelectionMode(false)
      setSelectedIds(new Set())
      setShowBulkDeleteWarning(false)
    }
  }, [selectionMode, students.length])

  useEffect(() => {
    const fetchData = async () => {
      const [studentsData, classListData] = await Promise.all([
        getStudentsByClassList(id),
        supabase.from('class_lists').select('name').eq('id', id).single()
      ])
      setStudents(studentsData)
      setClassListName(classListData.data?.name || 'Class list')
      setLoading(false)
    }
    fetchData()

    const studentsSub = supabase
      .channel(`students-changes-${channelId.current}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'students',
        filter: `class_list_id=eq.${id}`
      }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setStudents(prev => {
            const alreadyExists = prev.some(s => s.id === payload.new.id)
            if (alreadyExists) return prev
            return [...prev, payload.new]
          })
        }
        if (payload.eventType === 'UPDATE') {
          setStudents(prev => prev.map(s => s.id === payload.new.id ? payload.new : s))
        }
        if (payload.eventType === 'DELETE') {
          setStudents(prev => prev.filter(s => s.id !== payload.old.id))
        }
      })
      .subscribe()

    return () => {
      supabase.removeChannel(studentsSub)
    }
  }, [id])

  const handleAddStudent = async () => {
    setError('')

    if (!name.trim() || !regNumber.trim()) {
      setError('Both name and reg number are required')
      return false
    }

    setAddingStudent(true)

    const newStudent = {
      id: crypto.randomUUID(),
      name: name.trim(),
      reg_number: regNumber.trim(),
      serial_number: serialNumber.trim() || null
    }

    try {
      await createStudent(newStudent, id)
      const updated = await getStudentsByClassList(id)
      setStudents(updated)
      setName('')
      setRegNumber('')
      setSerialNumber('')
      setError('')
      posthog.capture('student_added_manually')
      notify.success('Student added')
      setAddingStudent(false)
      return true
    } catch (e) {
      setError('Failed to add student. Please try again.')
      console.error(e)
      setAddingStudent(false)
      return false
    }
  }

  const handleFileImport = async (e) => {
    const file = e.target.files[0]
    if (!file) return

    if (students.length > 0) {
      setPendingFile(file)
      setShowImportWarning(true)
      return
    }

    processFile(file)
  }

  const processFile = (file) => {
    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls')
    if (isExcel) {
      processExcel(file)
    } else {
      processCSV(file)
    }
  }

  const cleanValue = (val) => {
    if (val === null || val === undefined) return ''
    const str = val.toString().trim()
    // Handle scientific notation e.g. 2.0251499644E10
    if (/^\d+\.?\d*[eE]\+?\d+$/.test(str)) {
      return Math.round(parseFloat(str)).toString()
    }
    return str
  }

  const cleanSerial = (val) => {
    if (val === null || val === undefined) return null
    const str = val.toString().trim()
    // Handle float serials e.g. 1.0, 2.0
    if (/^\d+\.0+$/.test(str)) {
      return Math.floor(parseFloat(str)).toString()
    }
    return str
  }

  const findHeaderRow = (rows, getCols) => {
    const nameKeywords = ['name', 'names', 'fullname', 'studentname',
      'candidatesname', 'candidatename']
    const regKeywords = ['regno', 'regnumber', 'matric', 'matricno', 'matricnum', 'matricnumber',
      'registrationnumber', 'registrationno']

    for (let i = 0; i < Math.min(15, rows.length); i++) {
      const cols = getCols(rows[i])
      const normalized = cols.map(c =>
        c?.toString().toLowerCase().replace(/[^a-z]/g, '').trim()
      )
      const hasName = normalized.some(h => nameKeywords.includes(h))
      const hasReg = normalized.some(h => regKeywords.includes(h))
      if (hasName && hasReg) return i
    }
    return -1
  }

  const extractStudents = (rows, getCols) => {
    const headerRowIndex = findHeaderRow(rows, getCols)
    if (headerRowIndex === -1) return null

    const headerCols = getCols(rows[headerRowIndex]).map(c =>
      c?.toString().toLowerCase().replace(/[^a-z]/g, '').trim()
    )

    const nameIndex = headerCols.findIndex(h =>
      ['name', 'names', 'fullname', 'studentname', 'candidatesname', 'candidatename'].includes(h)
    )
    const regIndex = headerCols.findIndex(h =>
      ['regno', 'regnumber', 'matric', 'matricno', 'matricnum', 'matricnumber', 'registrationnumber', 'registrationno'].includes(h)
    )
    const serialIndex = headerCols.findIndex(h =>
      ['sn', 'sno', 'serial', 'serialnumber', 'no', 'number'].includes(h)
    )

    const dataRows = rows.slice(headerRowIndex + 1)
    const valid = []
    const incomplete = []

    for (let i = 0; i < dataRows.length; i++) {
      const cols = getCols(dataRows[i])
      const name = cleanValue(cols[nameIndex])
      const reg = cleanValue(cols[regIndex])
      const serial = serialIndex !== -1 ? cleanSerial(cols[serialIndex]) : null

      if (!name) continue // skip completely empty rows

      const regValid = isValidRegNumber(reg)
      const serialValid = isValidSerial(serial)

      const student = {
        id: crypto.randomUUID(),
        name,
        reg_number: regValid ? reg : '',
        serial_number: serialValid ? serial : null,
        _issues: [
          ...(!regValid ? ['missing or invalid reg number'] : []),
          ...(!serialValid ? ['missing or invalid serial number'] : [])
        ]
      }

      if (!regValid || !serialValid) {
        incomplete.push(student)
      } else {
        valid.push(student)
      }
    }

    return { valid, incomplete }
  }

  const importSummary = (total, needReview) =>
    `${total} student${total !== 1 ? 's' : ''} imported` +
    (needReview > 0 ? `, ${needReview} need review` : '')

  // Shared by Excel and CSV import. Big files go in chunks so the toast can show real progress.
  const saveImportedStudents = async (result) => {
    const toSave = [...result.valid, ...result.incomplete].map(({ _issues, ...s }) => s)
    const total = toSave.length
    const needReview = result.incomplete.length

    if (total === 0) {
      notify.info('No students found in that file')
      return
    }

    if (total <= BULK_CHUNK_SIZE) {
      await notify.run(
        () => bulkCreateStudents(toSave, id),
        {
          loading: `Importing ${total} student${total !== 1 ? 's' : ''}…`,
          success: () => importSummary(total, needReview),
          error: "Couldn't import the students."
        }
      )
      return
    }

    const progress = notify.progress(`Importing ${total} students…`, total)
    let imported = 0
    try {
      await bulkCreateStudents(toSave, id, (n) => {
        imported = n
        progress.update(n, `Importing ${n} / ${total}`)
      })
      progress.success(importSummary(total, needReview))
    } catch (e) {
      console.error(e)
      progress.error(
        imported > 0
          ? `Imported ${imported} of ${total}. Couldn't finish.`
          : "Couldn't import the students."
      )
      // Part of the file may already be saved, so resync the list
      try {
        setStudents(await getStudentsByClassList(id))
      } catch (syncError) {
        console.error(syncError)
      }
    }
  }

  const processExcel = (file) => {
    setImporting(true)

    const reader = new FileReader()
    reader.onload = async (event) => {
      try {
        const data = new Uint8Array(event.target.result)
        const workbook = XLSX.read(data, { type: 'array' })
        const sheet = workbook.Sheets[workbook.SheetNames[0]]
        const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 })

        if (rows.length < 2) {
          notify.error('That file looks empty.')
          return
        }

        const result = extractStudents(rows, (row) => row)

        if (!result) {
          notify.error('The file needs a name column and a reg or matric number column.')
          return
        }

        await saveImportedStudents(result)
      } catch (e) {
        console.error(e)
        notify.error("Couldn't read that file. Check the format and try again.")
      } finally {
        setImporting(false)
      }
    }
    reader.onerror = () => {
      notify.error("Couldn't read that file.")
      setImporting(false)
    }

    reader.readAsArrayBuffer(file)
  }

  const processCSV = (file) => {
    setImporting(true)

    const reader = new FileReader()
    reader.onload = async (event) => {
      try {
        const text = event.target.result
        const lines = text.trim().split('\n')

        const result = extractStudents(
          lines,
          (line) => line.split(',').map(c => c.trim())
        )

        if (!result) {
          notify.error('The CSV needs a name column and a reg or matric number column.')
          return
        }

        await saveImportedStudents(result)
      } catch (e) {
        console.error(e)
        notify.error("Couldn't read that file. Check the format and try again.")
      } finally {
        setImporting(false)
      }
    }
    reader.onerror = () => {
      notify.error("Couldn't read that file.")
      setImporting(false)
    }

    reader.readAsText(file)
  }

  const handleConfirmImport = () => {
    setShowImportWarning(false)
    processFile(pendingFile)
    setPendingFile(null)
  }

  const handleCancelImport = () => {
    setShowImportWarning(false)
    setPendingFile(null)
    fileInputRef.current.value = ''
  }

  const handleDeleteClick = (studentId) => {
    setStudentToDelete(studentId)
    setShowDeleteWarning(true)
  }

  const handleConfirmDelete = async () => {
    const studentId = studentToDelete
    setRemovingStudent(true)

    const { ok } = await notify.run(() => deleteStudent(studentId), {
      success: 'Student removed',
      error: "Couldn't remove the student."
    })

    if (ok) {
      setStudents(prev => prev.filter(s => s.id !== studentId))
      setShowDeleteWarning(false)
      setStudentToDelete(null)
    }
    // On failure the modal stays open so the user can retry
    setRemovingStudent(false)
  }

  // ── Selection mode ──────────────────────────────────────────────

  const enterSelectionMode = () => {
    haptic.tap()
    setEditingStudentId(null)
    setEditError('')
    setSelectedIds(new Set())
    setSelectionMode(true)
  }

  const exitSelectionMode = () => {
    setSelectionMode(false)
    setSelectedIds(new Set())
    setShowBulkDeleteWarning(false)
  }

  const toggleSelected = (studentId) => {
    haptic.tap()
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(studentId)) next.delete(studentId)
      else next.add(studentId)
      return next
    })
  }

  const handleConfirmBulkDelete = async () => {
    const ids = [...selectedIds]
    if (ids.length === 0) return

    const count = ids.length
    const label = `${count} student${count !== 1 ? 's' : ''}`
    setBulkDeleting(true)

    let ok = false

    if (count > BULK_CHUNK_SIZE) {
      // Several chunks, so show real progress
      const progress = notify.progress(`Deleting ${label}…`, count)
      let deleted = 0
      try {
        await deleteStudents(ids, id, (n) => {
          deleted = n
          progress.update(n, `Deleting ${n} / ${count}`)
        })
        progress.success(`${label} deleted`)
        ok = true
      } catch (e) {
        console.error(e)
        progress.error(
          deleted > 0
            ? `Deleted ${deleted} of ${count}. Couldn't finish.`
            : "Couldn't delete the selected students."
        )
      }
    } else {
      const result = await notify.run(() => deleteStudents(ids, id), {
        success: `${label} deleted`,
        error: "Couldn't delete the selected students."
      })
      ok = result.ok
    }

    if (ok) {
      const gone = new Set(ids)
      setStudents(prev => prev.filter(s => !gone.has(s.id)))
      exitSelectionMode()
    } else {
      setShowBulkDeleteWarning(false)
      // A chunk may have gone through before the failure, so resync with the server
      try {
        setStudents(await getStudentsByClassList(id))
      } catch (syncError) {
        console.error(syncError)
      }
    }
    setBulkDeleting(false)
  }

  const sortedStudents = [...students].sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name)
    if (sortBy === 'serial') {
      const aNum = parseInt(a.serial_number) || 0
      const bNum = parseInt(b.serial_number) || 0
      return aNum - bNum
    }
    return 0
  })

  const filteredStudents = sortedStudents.filter(s => {
    const matchesSearch =
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      (s.reg_number || '').toLowerCase().includes(search.toLowerCase()) ||
      (s.serial_number && s.serial_number.toLowerCase().includes(search.toLowerCase()))

    const matchesFilter = showIncompleteOnly
      ? !isValidRegNumber(s.reg_number)
      : true

    return matchesSearch && matchesFilter
  })

  // "Select all" acts on what is currently visible (search / incomplete filter),
  // but the selected count always reflects everything selected.
  const allVisibleSelected =
    filteredStudents.length > 0 && filteredStudents.every(s => selectedIds.has(s.id))

  const handleSelectAllToggle = () => {
    haptic.tap()
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        filteredStudents.forEach(s => next.delete(s.id))
      } else {
        filteredStudents.forEach(s => next.add(s.id))
      }
      return next
    })
  }

  const bulkDeleteMessage =
    selectedIds.size === students.length && students.length > 1
      ? `This will permanently delete all ${students.length} students from this list. This action cannot be undone.`
      : `Delete ${selectedIds.size} selected student${selectedIds.size !== 1 ? 's' : ''}? This can't be undone, and existing task entries won't be affected.`

  const handleEditClick = (student) => {
    setEditingStudentId(student.id)
    setEditName(student.name)
    setEditReg(student.reg_number || '')
    setEditSerial(student.serial_number || '')
    setEditError('')
  }

  const handleSaveEdit = async (studentId) => {
    const nameRegex = /^[a-zA-Z\s\-'\.]+$/

    if (!editName.trim()) {
      setEditError('Name is required')
      return
    }
    if (!nameRegex.test(editName.trim())) {
      setEditError('Name contains invalid characters')
      return
    }
    if (editReg.trim() && !isValidRegNumber(editReg.trim())) {
      setEditError('Reg number format is invalid')
      return
    }
    if (editSerial.trim() && !/^\d+$/.test(editSerial.trim())) {
      setEditError('Serial number must be a number')
      return
    }

    setSavingStudent(true)
    const { ok, data: updated } = await notify.run(
      () => updateStudent(studentId, {
        name: editName.trim(),
        reg_number: editReg.trim(),
        serial_number: editSerial.trim() || null
      }),
      { success: 'Student updated', error: "Couldn't save the changes." }
    )

    // On failure the edit form stays open with the typed values
    if (ok) {
      setStudents(prev => prev.map(s => s.id === studentId ? { ...s, ...updated } : s))
      setEditingStudentId(null)
      setEditError('')
    }
    setSavingStudent(false)
  }

  const handleCancelEdit = () => {
    setEditingStudentId(null)
    setEditName('')
    setEditReg('')
    setEditSerial('')
    setEditError('')
  }

  if (loading) return <RosterDetailSkeleton />

  return (
    <div>

      {!localStorage.getItem('roundup_tour_roster_detail') ? (
        <Tour steps={rosterDetailTourSteps} storageKey="roundup_tour_roster_detail" onComplete={() => {}} />
      ) : (
        students.length === 0 &&
        !localStorage.getItem('roundup_ever_added_students') && (
          <Tour steps={emptyRerouteTourSteps} storageKey="roundup_tour_empty_reroute" onComplete={() => {}} />
        )
      )}

      {showStudentsOnboardingBanner && !selectionMode && (
        <div className="roster-update-banner">
          <div className="roster-update-text">
            <p className="roster-update-title">Class list looking good?</p>
            <p className="roster-update-subtitle">
              Once you're happy with your student list, head back to finish setting up Roundup.
            </p>
          </div>
          <div className="roster-update-actions">
            <button
              className="btn-primary"
              style={{ fontSize: '13px', padding: '8px 14px', whiteSpace: 'nowrap' }}
              onClick={() => navigate('/')}
            >
              Yes, continue
            </button>
            <button
              className="btn-secondary"
              style={{ fontSize: '13px', padding: '8px 14px' }}
              onClick={() => {
                const currentSig = buildRecordSignature(students, ['id', 'name', 'reg_number'])
                sessionStorage.setItem('onboarding_dismissed_students_sig', currentSig)
                setShowStudentsOnboardingBanner(false)
              }}
            >
              Not yet
            </button>
          </div>
        </div>
      )}
      {showStudentsOnboardingBanner && !selectionMode && (
        <Tour steps={continueBannerTourSteps} storageKey="roundup_tour_continue_banner_students" onComplete={() => {}} />
      )}

      <div className="page-header">
        <Link to={backTo} state={state?.fromState} className="back-link">
          <FontAwesomeIcon icon={faChevronLeft} /> {backLabel}
        </Link>
        <span className="roster-count">{students.length} student{students.length !== 1 ? 's' : ''}</span>
      </div>

      <h1 className="page-title bold" style={{ marginBottom: '20px' }}>{classListName}</h1>

      {!selectionMode && (
        <div className="form-card student-upload-ctn" style={{ marginBottom: '16px' }}>
          <div className="add-students-section">
            <p className="add-students-section-title task-limit-title" style={{ textAlign: 'center' }}>Import a class list</p>
            <p className="add-students-section-desc" style={{ textAlign: 'center' }}>
              Fastest way — upload a CSV or Excel file with all your students' names and reg numbers.
            </p>
            <div className='students-add-btn'>
              <button
                className="btn-primary"
                onClick={() => !importing && fileInputRef.current.click()}
                disabled={importing}
                style={{ opacity: importing ? 0.6 : 1, display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                {importing ? <><Spinner size={14} />Importing...</> : (
                  <span><FontAwesomeIcon icon={faFileImport} /> Import list</span>
                )}
              </button>
            </div>
            <input
              ref={fileInputRef}
              accept=".csv, .xlsx, .xls"
              type="file"
              style={{ display: 'none' }}
              onChange={handleFileImport}
            />
          </div>

          <div className="or-divider">
            <span>OR</span>
          </div>

          <div className="add-students-section students-add-btn-manual">
            <p className="add-students-section-title task-limit-title" style={{ textAlign: 'center' }}>Add student manually</p>
            <p className="add-students-section-desc" style={{ textAlign: 'center' }}>For a quick single addition.</p>
            <div className='students-add-btn'>
              <button
                className="btn-secondary"
                onClick={() => setShowAddStudentModal(true)}
              >
                + Add student
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="form-card">
        {selectionMode ? (
          <div className="sel-bar">
            <button
              type="button"
              className="sel-bar-btn sel-bar-select"
              onClick={handleSelectAllToggle}
              disabled={filteredStudents.length === 0}
            >
              {allVisibleSelected ? 'Deselect all' : 'Select all'}
            </button>

            <span className="sel-bar-count" aria-live="polite">
              {selectedIds.size} selected
            </span>

            <div className="sel-bar-right">
              <button
                type="button"
                className="sel-delete-btn sel-delete-top"
                disabled={selectedIds.size === 0}
                onClick={() => setShowBulkDeleteWarning(true)}
              >
                <FontAwesomeIcon icon={faTrashCan} /> Delete
              </button>
              <button
                type="button"
                className="sel-bar-btn sel-bar-done"
                onClick={() => { haptic.tap(); exitSelectionMode() }}
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="class-list-title">
            <p>Student list</p>
          </div>
        )}

        {!selectionMode && incompleteStudents.length > 0 && !bannerDismissed && (
          <div className="incomplete-import-banner">
            <div className="incomplete-import-banner-text">
              <p className="incomplete-import-banner-title light-bold">
                ⚠️ {incompleteStudents.length} student{incompleteStudents.length !== 1 ? 's' : ''} imported with missing or invalid data
              </p>
              <p className="incomplete-import-banner-sub">
                These students were added but have missing or invalid reg numbers. Tap the ⋮ menu on a student, then choose Edit to fix them.
              </p>
            </div>
            <div className="incomplete-import-banner-actions">
              <button
                className="btn-primary"
                style={{ fontSize: '13px', padding: '8px 14px', whiteSpace: 'nowrap' }}
                onClick={() => {
                  sessionStorage.setItem(`incomplete_dismissed_${id}`, 'true')
                  setBannerDismissed(true)
                  setShowIncompleteOnly(true)
                }}
              >
                Review {incompleteStudents.length}
              </button>
              <button
                className="btn-secondary"
                style={{ fontSize: '13px', padding: '8px 14px', whiteSpace: 'nowrap' }}
                onClick={() => {
                  sessionStorage.setItem(`incomplete_dismissed_${id}`, 'true')
                  setBannerDismissed(true)
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <div id="manage-class-list">
          <div id='list-row-align'>
            <div id="input-wrapper">
              <FontAwesomeIcon icon={faSearch} className="input-icon" />
              <input
                className="form-input-search search-icon"
                type="text"
                placeholder="Search by name, reg or serial…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />

              {search && (
                <button
                  type="button"
                  className="input-clear-btn"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                >
                  <FontAwesomeIcon icon={faXmark} />
                </button>
              )}
            </div>
          </div>

          {showIncompleteOnly && (
            <button
              className="incomplete-filter-active"
              onClick={() => setShowIncompleteOnly(false)}
            >
              ⚠️ Showing incomplete only <span className="incomplete-filter-clear">✕ Clear</span>
            </button>
          )}

          {!selectionMode && (
            <div className='classlist-action-btns'>
              <label className='list-details-filter'><span style={{ marginRight: "5px" }}>Sort by:</span>
                <select
                  className="filter-input"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  style={{ width: 'auto', fontSize: '13px' }}
                >
                  <option value="serial">Serial no.</option>
                  <option value="name">A–Z</option>
                </select>
              </label>

              {students.length > 0 && (
                <button
                  type="button"
                  className="select-mode-btn"
                  onClick={enterSelectionMode}
                  disabled={importing}
                >
                  <FontAwesomeIcon icon={faListCheck} /> Select
                </button>
              )}
            </div>
          )}
        </div>

        {filteredStudents.length === 0 ? (
          <div className="empty-state" style={{ border: 'none', padding: '24px' }}>
            <p className="empty-title">
              {students.length === 0 ? 'No students yet' : 'No results found'}
            </p>
            <p className="empty-subtitle">
              {students.length === 0
                ? 'Import your class list or add students manually'
                : 'Try a different search'}
            </p>
          </div>
        ) : (
          <div className="student-list">
            <div className="rs-header">
              <span>S/N</span>
              <span>Name</span>
              <span className="rs-col-reg">Reg number</span>
              <span></span>
            </div>
            {filteredStudents.map(student => {
              const isSelected = selectedIds.has(student.id)

              const selectableProps = selectionMode
                ? {
                    role: 'checkbox',
                    'aria-checked': isSelected,
                    'aria-label': student.name,
                    tabIndex: 0,
                    onClick: () => toggleSelected(student.id),
                    onKeyDown: (e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault()
                        toggleSelected(student.id)
                      }
                    }
                  }
                : {}

              return (
                <div key={student.id} className="student-row-wrapper-edit">
                  {editingStudentId === student.id ? (
                    <div className="student-edit-form">
                      {editError && <p className="form-error" style={{ marginBottom: '8px' }}>{editError}</p>}
                      <div className="student-edit-inputs">
                        <input
                          className="form-input"
                          type="text"
                          placeholder="Full name"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                        />
                        <input
                          className="form-input"
                          type="text"
                          placeholder="Reg number"
                          value={editReg}
                          onChange={(e) => setEditReg(e.target.value)}
                        />
                        <input
                          className="form-input"
                          type="text"
                          placeholder="Serial number (optional)"
                          value={editSerial}
                          onChange={(e) => setEditSerial(e.target.value)}
                        />
                      </div>
                      <div className="student-edit-actions">
                        <button
                          className="btn-primary"
                          style={{ fontSize: '13px', padding: '7px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
                          onClick={() => handleSaveEdit(student.id)}
                          disabled={savingStudent}
                        >
                          {savingStudent ? <><Spinner size={12} /> Saving...</> : 'Save'}
                        </button>
                        <button
                          className="btn-secondary"
                          style={{ fontSize: '13px', padding: '7px 14px' }}
                          onClick={handleCancelEdit}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`rs-row ${selectionMode ? 'rs-row-selectable' : ''} ${isSelected ? 'rs-row-selected' : ''}`}
                      {...selectableProps}
                    >
                      <span className="rs-serial">{student.serial_number || '—'}</span>

                      <div className="rs-info">
                        <span className="rs-name">{student.name}</span>
                        {/* Mobile and tablet: reg number sits under the name */}
                        <span className="rs-reg rs-reg-mobile">
                          {student.reg_number || <span className="rs-missing">No reg number</span>}
                        </span>
                      </div>

                      {/* Desktop: reg number in its own column */}
                      <span className="rs-reg rs-col-reg">
                        {student.reg_number || <span className="rs-missing">No reg number</span>}
                      </span>

                      {selectionMode ? (
                        <span className={`rs-check ${isSelected ? 'rs-check-on' : ''}`} aria-hidden="true">
                          {isSelected && <FontAwesomeIcon icon={faCheck} />}
                        </span>
                      ) : (
                        <RowMenu
                          label={`Actions for ${student.name}`}
                          items={[
                            { label: 'Edit', icon: faPenToSquare, onClick: () => handleEditClick(student) },
                            { label: 'Remove', icon: faTrashCan, danger: true, onClick: () => handleDeleteClick(student.id) }
                          ]}
                        />
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Mobile: delete lives in a fixed bottom bar. Desktop uses the Delete button in the top bar. */}
      {selectionMode && (
        <div className="sel-bottom-bar">
          <button
            type="button"
            className="sel-delete-btn"
            disabled={selectedIds.size === 0}
            onClick={() => setShowBulkDeleteWarning(true)}
          >
            <FontAwesomeIcon icon={faTrashCan} /> {selectedIds.size > 0 ? `Delete (${selectedIds.size})` : 'Delete'}
          </button>
        </div>
      )}

      {showAddStudentModal && (
        <div className="modal-overlay" onClick={() => { setShowAddStudentModal(false); setError('') }}>
          <div className="modal-card" id="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '24px 24px 0 24px' }}>
              <p className="page-title bold" style={{ fontSize: '15px', marginBottom: '4px' }}>
                Add student manually
              </p>
              <p style={{ fontSize: '13px', color: '#888', marginBottom: '20px' }}>
                Add this student to your class list.
              </p>

              {error && <p className="form-error">{error}</p>}

              <div className="form-field">
                <label className="form-label">Full name</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Full name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Reg number</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Reg number"
                  value={regNumber}
                  onChange={(e) => setRegNumber(e.target.value)}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Serial number <span style={{ color: '#999', fontSize: '12px' }}>(optional)</span></label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Serial number"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                />
              </div>
            </div>

            <div style={{ padding: '16px 24px', borderTop: '1px solid #e5e5e5', display: 'flex', gap: '8px', background: '#fff', flexShrink: 0 }}>
              <button
                className="btn-primary"
                style={{ flex: 1, padding: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                onClick={async () => {
                  const success = await handleAddStudent()
                  if (success) setShowAddStudentModal(false)
                }}
                disabled={addingStudent}
              >
                {addingStudent ? <><Spinner size={14} /> Adding...</> : 'Add student'}
              </button>
              <button
                className="btn-secondary"
                style={{ flex: 1, padding: '10px' }}
                onClick={() => {
                  setShowAddStudentModal(false)
                  setError('')
                  setName('')
                  setRegNumber('')
                  setSerialNumber('')
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showImportWarning && (
        <ConfirmModal
          message="Students already exist in this list. Uploading will add to the existing list. Do you want to continue?"
          onConfirm={handleConfirmImport}
          onCancel={handleCancelImport}
        />
      )}

      {showBulkDeleteWarning && (
        <ConfirmModal
          message={bulkDeleteMessage}
          onConfirm={handleConfirmBulkDelete}
          onCancel={() => setShowBulkDeleteWarning(false)}
          loading={bulkDeleting}
        />
      )}

      {showDeleteWarning && (
        <ConfirmModal
          message="Are you sure you want to remove this student? This won't affect existing task entries."
          onConfirm={handleConfirmDelete}
          onCancel={() => {
            setShowDeleteWarning(false)
            setStudentToDelete(null)
            setRemovingStudent(false)
          }}
          loading={removingStudent}
        />
      )}
    </div>
  )
}

export default RosterDetail
