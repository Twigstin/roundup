import { supabase } from './supabase'
import { reportSuccess, reportFailure } from '../context/networkReporter'

//const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms))

const getUserId = async () => {
  const { data: { session } } = await supabase.auth.getSession()
  return session?.user?.id
}

//Tasks

export const getTasks = async () => {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .order('updated_at', { ascending: false, nullsFirst: false })
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}

export const createTask = async (task) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('tasks')
    .insert([{ ...task, user_id: userId }])
    .select()
    .single()
  if (error) throw error
  return data
}

export const updateTask = async (taskId, updates) => {
  const { data, error } = await supabase
    .from('tasks')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', taskId)
    .select()
    .single()
  if (error) throw error
  return data
}

export const updateTaskItem = async (taskItemId, name) => {
  const { data, error } = await supabase
    .from('task_items')
    .update({ name })
    .eq('id', taskItemId)
    .select()
    .single()
  if (error) throw error
  return data
}

export const deleteTask = async (taskId) => {
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', taskId)
  if (error) throw error
}

export const getDashboardStats = async () => {
  const { data, error } = await supabase
    .from('entries')
    .select('task_id, status, collected')
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}


//Roster Meta

export const getRosterMeta = async () => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('roster_meta')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error && error.code !== 'PGRST116') throw error
  return data || { updated_at: null, change_type: null }
}

export const setRosterUpdatedAt = async (changeType = 'added', classListId = null) => {
  const userId = await getUserId()
  const { error } = await supabase
    .from('roster_meta')
    .upsert({
      user_id: userId,
      updated_at: new Date().toISOString(),
      change_type: changeType,
      class_list_id: classListId
    }, { onConflict: 'user_id' })
    .select()
  if (error) throw error
}





//Students

export const getStudents = async () => {
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .order('name', { ascending: true })
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}

export const createStudent = async (student, classListId) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('students')
    .insert([{ ...student, user_id: userId, class_list_id: classListId }])
    .select()
    .single()
  if (error) throw error
  await setRosterUpdatedAt('added', classListId)
  return data
}

export const updateStudent = async (studentId, updates) => {
  const { data, error } = await supabase
    .from('students')
    .update(updates)
    .eq('id', studentId)
    .select()
    .single()
  if (error) throw error
  return data
}

// Bulk writes go in chunks so long lists don't hit request limits and callers can show progress.
export const BULK_CHUNK_SIZE = 100

// onProgress(insertedSoFar) fires after each chunk. A failure part-way leaves earlier chunks saved.
export const bulkCreateStudents = async (newStudents, classListId, onProgress) => {
  const userId = await getUserId()
  const studentsWithUser = newStudents.map(s => ({
    ...s,
    user_id: userId,
    class_list_id: classListId
  }))

  const inserted = []
  let failure = null

  for (let i = 0; i < studentsWithUser.length; i += BULK_CHUNK_SIZE) {
    const { data, error } = await supabase
      .from('students')
      .insert(studentsWithUser.slice(i, i + BULK_CHUNK_SIZE))
      .select()
    if (error) {
      failure = error
      break
    }
    inserted.push(...(data || []))
    onProgress?.(inserted.length)
  }

  if (inserted.length > 0) await setRosterUpdatedAt('added', classListId)
  if (failure) throw failure
  return inserted
}

export const deleteStudent = async (studentId, classListId = null) => {
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('id', studentId)
  if (error) throw error
  await setRosterUpdatedAt('removed', classListId)
}

// onProgress(deletedSoFar) fires after each chunk. A failure part-way leaves earlier chunks deleted.
export const deleteStudents = async (studentIds, classListId = null, onProgress) => {
  if (!studentIds.length) return
  const userId = await getUserId()

  let deleted = 0
  let failure = null

  for (let i = 0; i < studentIds.length; i += BULK_CHUNK_SIZE) {
    const chunk = studentIds.slice(i, i + BULK_CHUNK_SIZE)
    const { error } = await supabase
      .from('students')
      .delete()
      .in('id', chunk)
      .eq('user_id', userId)
    if (error) {
      failure = error
      break
    }
    deleted += chunk.length
    onProgress?.(deleted)
  }

  if (deleted > 0) await setRosterUpdatedAt('removed', classListId)
  if (failure) throw failure
}

export const clearAllStudents = async () => {
  const userId = await getUserId()
  const { error } = await supabase
    .from('students')
    .delete()
    .eq('user_id', userId)
  if (error) throw error
  await setRosterUpdatedAt('removed')
}

//Entries

export const getEntries = async (taskId) => {
  const { data, error } = await supabase
    .from('entries')
    .select('*')
    .eq('task_id', taskId)
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}

export const createEntry = async (entry) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('entries')
    .insert([{ ...entry, user_id: userId }])
    .select()
    .single()
  if (error) throw error
  return data
}

export const bulkCreateEntries = async (newEntries) => {
  const userId = await getUserId()
  const entriesWithUser = newEntries.map(e => ({ ...e, user_id: userId }))
  const { data, error } = await supabase
    .from('entries')
    .insert(entriesWithUser)
    .select()
  if (error) throw error
  return data
}

export const updateEntry = async (entryId, updates) => {
  const { data, error } = await supabase
    .from('entries')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', entryId)
    .select()
    .single()
  if (error) throw error

  if (data?.task_id) {
    await supabase
      .from('tasks')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', data.task_id)
  }

  return data
}

export const populateTaskEntries = async (taskId, taskType, students) => {
  const existingEntries = await getEntries(taskId)
  const existingRegNumbers = existingEntries.map(e => e.student_reg_number)
  const newStudents = students.filter(s => !existingRegNumbers.includes(s.reg_number))

  const defaultStatus = taskType === 'payment' ? 'not_paid'
    : taskType === 'attendance' ? 'absent'
    : 'pending'

  if (newStudents.length === 0) return []

  const newEntries = newStudents.map(s => ({
    id: crypto.randomUUID(),
    task_id: taskId,
    student_id: s.id,
    student_name: s.name,
    student_reg_number: s.reg_number,
    status: defaultStatus,
    collected: false,
    note: '',
    updated_at: new Date().toISOString()
  }))

  const result = await bulkCreateEntries(newEntries)

  await supabase
    .from('tasks')
    .update({ roster_synced_at: new Date().toISOString() })
    .eq('id', taskId)

  return result
}

export const syncTaskRoster = async (taskId) => {
  const { error } = await supabase
    .from('tasks')
    .update({ roster_synced_at: new Date().toISOString() })
    .eq('id', taskId)
  if (error) throw error
}


//Class Lists

export const getClassLists = async () => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('class_lists')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false, nullsFirst: false })
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}

export const createClassList = async (name) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('class_lists')
    .insert([{ user_id: userId, name }])
    .select()
    .single()
  if (error) throw error
  return data
}

export const updateClassList = async (classListId, name) => {
  const { data, error } = await supabase
    .from('class_lists')
    .update({ name, updated_at: new Date().toISOString() })
    .eq('id', classListId)
    .select()
    .single()
  if (error) throw error
  return data
}

export const deleteClassList = async (classListId) => {
  const { error } = await supabase
    .from('class_lists')
    .delete()
    .eq('id', classListId)
  if (error) throw error
}

export const getStudentsByClassList = async (classListId) => {
  const { data, error } = await supabase
    .from('students')
    .select('*')
    .eq('class_list_id', classListId)
    .order('name', { ascending: true })
  if (error) {
    reportFailure()
    throw error
  }
  reportSuccess()
  return data
}


//referrals

export const getReferralStats = async (userId) => {
  const { data, error } = await supabase
    .from('referrals')
    .select('referred_id, signed_up_at, activated_at')
    .eq('referrer_id', userId)
  if (error) return { total: 0, signedUp: 0, activated: 0, referrals: [] }
  return {
    total: data.length,
    signedUp: data.length,
    activated: data.filter(r => r.activated_at).length,
    referrals: data
  }
}

export const markReferralActivated = async (userId) => {
  await supabase
    .from('referrals')
    .update({ activated_at: new Date().toISOString() })
    .eq('referred_id', userId)
    .is('activated_at', null)
}



// ─── TASK ITEMS ───────────────────────────────────────────────────────────────

export const getTaskItems = async (taskId) => {
  const { data, error } = await supabase
    .from('task_items')
    .select('*')
    .eq('task_id', taskId)
    .order('position', { ascending: true })
  if (error) throw error
  return data
}

export const createTaskItems = async (taskId, courses) => {
  // courses is now [{name, courseId}] instead of just names
  const userId = await getUserId()
  const items = courses.map((course, index) => ({
    task_id: taskId,
    user_id: userId,
    name: course.name,
    class_list_course_id: course.courseId || null,
    position: index
  }))
  const { data, error } = await supabase
    .from('task_items')
    .insert(items)
    .select()
  if (error) throw error
  return data
}

export const deleteTaskItem = async (itemId) => {
  const { error } = await supabase
    .from('task_items')
    .delete()
    .eq('id', itemId)
  if (error) throw error
}

// ─── ITEM ENTRIES ─────────────────────────────────────────────────────────────

export const getItemEntries = async (taskId) => {
  const { data, error } = await supabase
    .from('item_entries')
    .select('*')
    .eq('task_id', taskId)
  if (error) throw error
  return data
}

export const addItemEntry = async (entry) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('item_entries')
    .insert([{ ...entry, user_id: userId }])
    .select()
    .single()
  if (error) throw error
  return data
}

export const bulkAddItemEntries = async (entries) => {
  const userId = await getUserId()
  const withUser = entries.map(e => ({ ...e, user_id: userId }))
  const { data, error } = await supabase
    .from('item_entries')
    .insert(withUser)
    .select()
  if (error) throw error
  return data
}

export const updateItemEntry = async (entryId, updates) => {
  const { data, error } = await supabase
    .from('item_entries')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', entryId)
    .select()
    .single()
  if (error) throw error
  return data
}

export const removeItemEntry = async (taskItemId, studentId) => {
  const { error } = await supabase
    .from('item_entries')
    .delete()
    .eq('task_item_id', taskItemId)
    .eq('student_id', studentId)
  if (error) throw error
}

// Deletes one entry by its own id. Use this instead of removeItemEntry: entries saved
// without a linked student have student_id = null, and .eq('student_id', null) sends
// "student_id=eq.null", which Postgres rejects as an invalid uuid (400).
export const removeItemEntryById = async (entryId) => {
  const { error } = await supabase
    .from('item_entries')
    .delete()
    .eq('id', entryId)
  if (error) throw error
}









// ─── COURSES ───────────────────────────────────────────────────────

export const getCourses = async () => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('class_list_courses')
    .select('*')
    .eq('user_id', userId)
    .order('position', { ascending: true })
  if (error) throw error
  return data
}

export const createCourse = async (name, position) => {
  const userId = await getUserId()
  const { data, error } = await supabase
    .from('class_list_courses')
    .insert([{ user_id: userId, name, position }])
    .select()
    .single()
  if (error) throw error
  return data
}

export const updateCourse = async (courseId, name) => {
  const { data, error } = await supabase
    .from('class_list_courses')
    .update({ name })
    .eq('id', courseId)
    .select()
    .single()
  if (error) throw error
  return data
}

// Deletes several courses at once, in chunks. onProgress isn't needed (lists are small),
// but a failure part-way leaves earlier chunks deleted, so callers should resync.
export const deleteCourses = async (courseIds) => {
  if (!courseIds.length) return
  const userId = await getUserId()
  for (let i = 0; i < courseIds.length; i += BULK_CHUNK_SIZE) {
    const { error } = await supabase
      .from('class_list_courses')
      .delete()
      .in('id', courseIds.slice(i, i + BULK_CHUNK_SIZE))
      .eq('user_id', userId)
    if (error) throw error
  }
}

export const deleteCourse = async (courseId) => {
  const { error } = await supabase
    .from('class_list_courses')
    .delete()
    .eq('id', courseId)
  if (error) throw error
}



export const getEntriesByTask = async (taskId) => {
  const { data, error } = await supabase
    .from('entries')
    .select('*')
    .eq('task_id', taskId)
  if (error) throw error
  return data
}

// task updates checker
export const touchTask = async (taskId) => {
  const { error } = await supabase
    .from('tasks')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', taskId)
  if (error) console.error('Failed to touch task:', error)
}


export const buildRecordSignature = (items, fields) =>
  items
    .map(item => fields.map(f => item[f] ?? '').join(':'))
    .sort()
    .join('|')