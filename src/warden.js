import { supabase } from './supabaseClient.js'
import { students as demoStudents } from './demoData.js'

// =====================================
// WARDEN DASHBOARD
// =====================================

export function renderWardenDashboard(
  app,
  {
    notices = [],
    complaints = [],
    onLogout = () => {},
    wardenProfile = null,
    hostel: assignedHostel = null
  } = {}
) {
  let activePage = 'overview'

  let selectedRoom = null
  let selectedStudentId = null
  let editingStudentId = null

  let students = []
  let rooms = []
  let attendance = []

  let loading = true
  let loadError = ''

  const demoMode = !assignedHostel?.id

  const wardenName = wardenProfile?.full_name || 'Warden'
  const hostelName = assignedHostel?.name || 'Demo Hostel'

  const roomHistory = new Map()

  let studentFilters = {
    search: '',
    room: 'all',
    course: 'all',
    year: 'all'
  }

  let attendanceFilters = {
    date: getTodayISO(),
    status: 'all',
    search: ''
  }

  const titles = {
    overview: 'Overview',
    students: 'Students',
    rooms: 'Room Management',
    attendance: 'Attendance',
    notices: 'Notice Management',
    complaints: 'Complaints'
  }

  // =====================================
  // HELPER FUNCTIONS
  // =====================================

  function safe(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char])
  }

  function display(value) {
    return String(value || '').trim() || 'Not Provided'
  }

  function createId() {
    return window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : `ID${Date.now()}_${Math.random().toString(36).slice(2)}`
  }

  function getDate() {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata'
    }).format(new Date())
  }

  function getTime() {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    }).format(new Date())
  }

  function getTodayISO() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date())

    const values = {}

    parts.forEach(part => {
      values[part.type] = part.value
    })

    return `${values.year}-${values.month}-${values.day}`
  }

  function formatDate(dateValue) {
    if (!dateValue) return ''

    const [year, month, day] = dateValue.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))

    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC'
    }).format(date)
  }

  function getRoomLabel(roomNumber) {
    return roomNumber === null || roomNumber === undefined
      ? 'Not Assigned'
      : `Room ${roomNumber}`
  }

  function getOccupancy(roomNumber) {
    return students.filter(
      student => student.room === roomNumber
    ).length
  }

  function getAssignedCount() {
    return students.filter(
      student => student.room !== null
    ).length
  }

  function getUnassignedCount() {
    return students.filter(
      student => student.room === null
    ).length
  }

  function getRoomOptions(currentRoom) {
    return `
      <option value="" ${currentRoom === null ? 'selected' : ''}>
        Not Assigned
      </option>

      ${rooms.map(room => `
        <option
          value="${room.roomNumber}"
          ${currentRoom === room.roomNumber ? 'selected' : ''}
        >
          Room ${room.roomNumber}
          (${getOccupancy(room.roomNumber)} Students)
        </option>
      `).join('')}
    `
  }

  function getAttendanceRecord(studentId, date) {
    return attendance.find(record =>
      record.studentId === studentId &&
      record.date === date
    )
  }

  function showFeedback(elementId, message, isError = false) {
    const element = document.querySelector(`#${elementId}`)

    if (!element) return

    element.textContent = message
    element.className = isError
      ? 'warden-feedback error'
      : 'warden-feedback'
  }

  // =====================================
  // LOAD DATABASE DATA
  // =====================================

  async function loadData() {
    loading = true
    loadError = ''

    render()

    try {
      if (demoMode) {
        students = demoStudents.map(student => ({
          ...student,
          databaseId: null,
          hostel: hostelName,
          assignmentHistory: student.assignmentHistory || []
        }))

        rooms = Array.from({ length: 11 }, (_, index) => ({
          id: `demo-room-${index}`,
          roomNumber: index
        }))

        loading = false
        render()
        return
      }

      if (!wardenProfile?.id || !assignedHostel?.id) {
        throw new Error(
          'Warden profile or assigned hostel is missing.'
        )
      }

      const studentResult = await supabase
        .from('students')
        .select(`
          id,
          student_code,
          full_name,
          email,
          mobile,
          course,
          academic_year,
          hostel_id,
          room_number,
          auth_user_id
        `)
        .eq('hostel_id', assignedHostel.id)
        .order('full_name')

      if (studentResult.error) {
        throw studentResult.error
      }

      const roomResult = await supabase
        .from('rooms')
        .select('id, room_number')
        .eq('hostel_id', assignedHostel.id)
        .order('room_number')

      if (roomResult.error) {
        throw roomResult.error
      }

      students = (studentResult.data || []).map(student => ({
        id: String(student.student_code || student.id),
        databaseId: student.id,
        name: student.full_name,
        email: student.email || '',
        mobile: student.mobile || '',
        course: student.course || '',
        year: student.academic_year || '',
        hostel: assignedHostel.name,
        hostelId: student.hostel_id,
        room: student.room_number ?? null,
        authUserId: student.auth_user_id || null,
        wardenName,
        assignmentHistory: roomHistory.get(student.id) || []
      }))

      rooms = (roomResult.data || []).map(room => ({
        id: room.id,
        roomNumber: room.room_number
      }))

      loading = false

    } catch (error) {
      console.error('Warden database loading failed:', error)

      loading = false
      loadError = error.message ||
        'Unable to load Warden database records.'
    }

    render()
  }

  // =====================================
  // STUDENT PROFILE
  // =====================================

  function renderStudentProfile(student) {
    const history = student.assignmentHistory || []

    if (editingStudentId === student.id) {
      return `
        <div class="warden-page-heading">
          <div>
            <span class="warden-eyebrow">STUDENT RECORD</span>
            <h1>Edit Student Details</h1>
            <p>Update available student information.</p>
          </div>

          <button
            type="button"
            id="cancelStudentEdit"
            class="warden-secondary-button"
          >
            ← Cancel
          </button>
        </div>

        <section class="warden-card">
          <div class="warden-card-heading">
            <h2>Edit Profile</h2>
            <span>${safe(student.id)}</span>
          </div>

          <form id="editStudentForm" class="warden-form">
            <div>
              <label for="editStudentName">
                Full Name <span>*</span>
              </label>

              <input
                id="editStudentName"
                type="text"
                maxlength="100"
                value="${safe(student.name)}"
                required
              >
            </div>

            <div>
              <label for="editStudentEmail">
                Email Address (Optional)
              </label>

              <input
                id="editStudentEmail"
                type="email"
                maxlength="150"
                value="${safe(student.email)}"
              >
            </div>

            <div>
              <label for="editStudentMobile">
                Mobile Number (Optional)
              </label>

              <input
                id="editStudentMobile"
                type="tel"
                inputmode="numeric"
                maxlength="10"
                pattern="[6-9][0-9]{9}"
                value="${safe(student.mobile)}"
              >
            </div>

            <div>
              <label for="editStudentCourse">
                Degree / Course (Optional)
              </label>

              <input
                id="editStudentCourse"
                type="text"
                maxlength="120"
                value="${safe(student.course)}"
              >
            </div>

            <div>
              <label for="editStudentYear">
                Academic Year (Optional)
              </label>

              <select id="editStudentYear">
                <option value="">Not Selected</option>

                ${[
                  'First Year',
                  'Second Year',
                  'Third Year',
                  'Fourth Year',
                  'Fifth Year',
                  'Other'
                ].map(year => `
                  <option
                    value="${year}"
                    ${student.year === year ? 'selected' : ''}
                  >
                    ${year}
                  </option>
                `).join('')}
              </select>
            </div>

            <button
              type="submit"
              class="warden-primary-button"
            >
              Save Changes
            </button>
          </form>

          <div
            id="editStudentMessage"
            class="warden-feedback"
            aria-live="polite"
          ></div>
        </section>
      `
    }

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">STUDENT RECORD</span>
          <h1>Student Profile</h1>
          <p>Complete student information and room history.</p>
        </div>

        <div class="warden-profile-actions">
          <button
            type="button"
            id="editStudentButton"
            class="warden-edit-button"
          >
            ✎ Edit Details
          </button>

          <button
            type="button"
            id="backToStudents"
            class="warden-secondary-button"
          >
            ← Back
          </button>
        </div>
      </div>

      <section class="warden-card">
        <div class="warden-profile-header">
          <div class="warden-profile-avatar">
            ${safe(student.name.charAt(0).toUpperCase())}
          </div>

          <div>
            <h2>${safe(student.name)}</h2>
            <p>${safe(display(student.course))}</p>

            <span class="warden-room-tag">
              ${safe(student.id)}
            </span>
          </div>
        </div>

        <div class="warden-card-heading">
          <h2>Personal & Academic Details</h2>
          <span>Student Information</span>
        </div>

        <div class="warden-profile-grid">
          <div class="warden-profile-field">
            <span>Full Name</span>
            <strong>${safe(student.name)}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Student ID</span>
            <strong>${safe(student.id)}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Email Address</span>
            <strong>${safe(display(student.email))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Mobile Number</span>
            <strong>${safe(display(student.mobile))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Degree / Course</span>
            <strong>${safe(display(student.course))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Academic Year</span>
            <strong>${safe(display(student.year))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Assigned Hostel</span>
            <strong>${safe(display(student.hostel))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Current Room</span>
            <strong>${safe(getRoomLabel(student.room))}</strong>
          </div>

          <div class="warden-profile-field">
            <span>Room Assignment Changes</span>
            <strong>${history.length}</strong>
          </div>
        </div>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <div>
            <h2>Student Login Access</h2>
            <p class="warden-muted">
              Login account status for this student.
            </p>
          </div>

          <span class="warden-demo-tag">
            ${student.authUserId ? 'ACCOUNT LINKED' : 'NOT CREATED'}
          </span>
        </div>

        ${student.authUserId
          ? `
            <p class="warden-muted">
              A Student Login account is already linked to this student record.
            </p>
          `
          : `
            <p class="warden-muted">
              Send a secure account invitation to the student's registered email address.
            </p>

            ${student.email
              ? `
                <button
                  type="button"
                  id="createStudentLogin"
                  class="warden-primary-button"
                  ${demoMode ? 'disabled' : ''}
                >
                  ✉ Create Student Login & Send Invitation
                </button>
              `
              : `
                <p class="warden-feedback error">
                  Add a valid email address using Edit Details before creating a login.
                </p>
              `
            }

            <div
              id="createStudentLoginMessage"
              class="warden-feedback"
              aria-live="polite"
            ></div>
          `
        }

        <p class="warden-demo-note">
          The student will receive an email invitation to set a password.
        </p>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <div>
            <h2>Room Assignment History</h2>
            <p class="warden-muted">
              Recent room changes during this session.
            </p>
          </div>

          <span>${history.length} Records</span>
        </div>

        ${history.length === 0
          ? `
            <div class="warden-history-empty">
              <div>◷</div>
              <h3>No Room Changes Recorded</h3>
              <p>
                Room assignment changes made during this session
                will appear here.
              </p>
            </div>
          `
          : `
            <div class="warden-history-list">
              ${history.slice().reverse().map((record, index) => `
                <article class="warden-history-item">
                  <div class="warden-history-marker">
                    ${history.length - index}
                  </div>

                  <div class="warden-history-content">
                    <strong>
                      ${safe(getRoomLabel(record.fromRoom))}
                      <span class="warden-history-arrow">→</span>
                      ${safe(getRoomLabel(record.toRoom))}
                    </strong>

                    <p>
                      ${record.fromRoom === null
                        ? 'Student room assigned'
                        : record.toRoom === null
                          ? 'Student room unassigned'
                          : 'Student room changed'}
                    </p>

                    <div class="warden-history-date">
                      <span>▦ ${safe(record.date)}</span>
                      <span>◷ ${safe(record.time)}</span>
                    </div>

                    <p class="warden-history-actor">
                      Changed by: ${safe(record.changedBy)}
                    </p>

                    ${record.reason ? `
                      <p class="warden-history-reason">
                        Reason: ${safe(record.reason)}
                      </p>
                    ` : ''}
                  </div>
                </article>
              `).join('')}
            </div>
          `
        }

        <p class="warden-demo-note">
          The database records room assignment changes.
          This list currently shows changes made during this active session.
        </p>
      </section>
    `
  }

  // =====================================
  // STUDENT MANAGEMENT
  // =====================================

  function renderStudents() {
    const selectedStudent = students.find(
      student => student.id === selectedStudentId
    )

    if (selectedStudent) {
      return renderStudentProfile(selectedStudent)
    }

    const courses = [...new Set(
      students.map(student => student.course).filter(Boolean)
    )].sort()

    const years = [...new Set(
      students.map(student => student.year).filter(Boolean)
    )].sort()

    const filteredStudents = students.filter(student => {
      const search = studentFilters.search.toLowerCase()

      const searchableText = [
        student.name,
        student.id,
        student.email,
        student.mobile,
        student.course,
        student.year
      ].join(' ').toLowerCase()

      const matchesSearch =
        !search || searchableText.includes(search)

      let matchesRoom = true

      if (studentFilters.room === 'unassigned') {
        matchesRoom = student.room === null
      } else if (studentFilters.room.startsWith('room:')) {
        const roomNumber = Number(
          studentFilters.room.replace('room:', '')
        )

        matchesRoom = student.room === roomNumber
      }

      const matchesCourse =
        studentFilters.course === 'all' ||
        student.course === studentFilters.course

      const matchesYear =
        studentFilters.year === 'all' ||
        student.year === studentFilters.year

      return (
        matchesSearch &&
        matchesRoom &&
        matchesCourse &&
        matchesYear
      )
    })

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">HOSTEL RECORDS</span>
          <h1>Student Management</h1>
          <p>Add students, assign rooms and manage student profiles.</p>
        </div>

        <span class="warden-demo-tag">
          ${demoMode ? 'DEMO PREVIEW' : 'DATABASE CONNECTED'}
        </span>
      </div>

      <section class="warden-stats-grid">
        <article class="warden-stat-card">
          <span class="warden-stat-icon blue">♙</span>
          <span class="warden-stat-label">TOTAL STUDENTS</span>
          <strong>${students.length}</strong>
          <small>Student records</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon green">✓</span>
          <span class="warden-stat-label">ROOM ASSIGNED</span>
          <strong>${getAssignedCount()}</strong>
          <small>Students assigned</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon orange">!</span>
          <span class="warden-stat-label">NOT ASSIGNED</span>
          <strong>${getUnassignedCount()}</strong>
          <small>Awaiting assignment</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon purple">⌂</span>
          <span class="warden-stat-label">TOTAL ROOMS</span>
          <strong>${rooms.length}</strong>
          <small>Available in this hostel</small>
        </article>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Add New Student</h2>
          <span>Student Registration</span>
        </div>

        <form id="addStudentForm" class="warden-form">
          <div>
            <label for="studentName">
              Full Name <span>*</span>
            </label>

            <input
              type="text"
              id="studentName"
              maxlength="100"
              placeholder="Enter student's full name"
              required
            >
          </div>

          <div>
            <label for="studentEmail">
              Email Address (Optional)
            </label>

            <input
              type="email"
              id="studentEmail"
              maxlength="150"
              placeholder="student@example.com"
            >
          </div>

          <div>
            <label for="studentMobile">
              Mobile Number (Optional)
            </label>

            <input
              type="tel"
              id="studentMobile"
              inputmode="numeric"
              maxlength="10"
              pattern="[6-9][0-9]{9}"
              placeholder="10-digit mobile number"
            >
          </div>

          <div>
            <label for="studentCourse">
              Degree / Course (Optional)
            </label>

            <input
              type="text"
              id="studentCourse"
              maxlength="120"
              placeholder="Enter Degree / Course Name"
            >
          </div>

          <div>
            <label for="studentYear">
              Academic Year (Optional)
            </label>

            <select id="studentYear">
              <option value="">Not Selected</option>
              <option>First Year</option>
              <option>Second Year</option>
              <option>Third Year</option>
              <option>Fourth Year</option>
              <option>Fifth Year</option>
              <option>Other</option>
            </select>
          </div>

          <button type="submit" class="warden-primary-button">
            + Add Student
          </button>
        </form>

        <div
          id="studentMessage"
          class="warden-feedback"
          aria-live="polite"
        ></div>

        <p class="warden-demo-note">
          Only Full Name is compulsory. Student ID is generated automatically.
          Student Login Account is not created at this step.
        </p>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Student Directory</h2>
          <span>${filteredStudents.length} of ${students.length} Students</span>
        </div>

        <form id="studentFilterForm" class="warden-student-filter-form">
          <div>
            <label for="studentSearch">Search Student</label>

            <input
              type="search"
              id="studentSearch"
              value="${safe(studentFilters.search)}"
              placeholder="Name, ID, email or mobile..."
            >
          </div>

          <div>
            <label for="filterStudentRoom">Filter by Room</label>

            <select id="filterStudentRoom">
              <option
                value="all"
                ${studentFilters.room === 'all' ? 'selected' : ''}
              >
                All Rooms
              </option>

              <option
                value="unassigned"
                ${studentFilters.room === 'unassigned' ? 'selected' : ''}
              >
                Not Assigned
              </option>

              ${rooms.map(room => `
                <option
                  value="room:${room.roomNumber}"
                  ${studentFilters.room === `room:${room.roomNumber}` ? 'selected' : ''}
                >
                  Room ${room.roomNumber}
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label for="filterStudentCourse">Filter by Course</label>

            <select id="filterStudentCourse">
              <option value="all">All Courses</option>

              ${courses.map(course => `
                <option
                  value="${safe(course)}"
                  ${studentFilters.course === course ? 'selected' : ''}
                >
                  ${safe(course)}
                </option>
              `).join('')}
            </select>
          </div>

          <div>
            <label for="filterStudentYear">Filter by Academic Year</label>

            <select id="filterStudentYear">
              <option value="all">All Years</option>

              ${years.map(year => `
                <option
                  value="${safe(year)}"
                  ${studentFilters.year === year ? 'selected' : ''}
                >
                  ${safe(year)}
                </option>
              `).join('')}
            </select>
          </div>

          <div class="warden-filter-actions">
            <button type="submit" class="warden-primary-button">
              Apply Filters
            </button>

            <button
              type="button"
              id="clearStudentFilters"
              class="warden-secondary-button"
            >
              Clear Filters
            </button>
          </div>
        </form>

        <p class="warden-filter-result">
          Showing ${filteredStudents.length} of ${students.length} students
        </p>

        <div class="warden-table-wrap">
          <table class="warden-table">
            <thead>
              <tr>
                <th>Student Details</th>
                <th>Degree / Course</th>
                <th>Year</th>
                <th>Assigned Room</th>
                <th>Room Assignment</th>
                <th>Profile</th>
              </tr>
            </thead>

            <tbody>
              ${filteredStudents.map(student => `
                <tr>
                  <td>
                    <strong>${safe(student.name)}</strong>
                    <br>
                    <span>${safe(display(student.email))}</span>
                    <br>
                    <span>${safe(display(student.mobile))}</span>
                    <br>
                    <small>${safe(student.id)}</small>
                  </td>

                  <td>${safe(display(student.course))}</td>
                  <td>${safe(display(student.year))}</td>

                  <td>
                    ${student.room === null
                      ? '<span class="room-full">Not Assigned</span>'
                      : `<span class="warden-room-tag">Room ${student.room}</span>`
                    }
                  </td>

                  <td>
                    <div class="room-assignment-control">
                      <select
                        class="student-room-select"
                        data-student-id="${safe(student.id)}"
                        aria-label="Select room for ${safe(student.name)}"
                        ${demoMode ? 'disabled' : ''}
                      >
                        ${getRoomOptions(student.room)}
                      </select>

                      <button
                        type="button"
                        class="warden-secondary-button"
                        data-assign-room="${safe(student.id)}"
                        ${demoMode ? 'disabled' : ''}
                      >
                        Assign
                      </button>
                    </div>
                  </td>

                  <td>
                    <button
                      type="button"
                      class="warden-profile-button"
                      data-view-student="${safe(student.id)}"
                    >
                      View Profile →
                    </button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        ${filteredStudents.length === 0
          ? `
            <div class="warden-no-students">
              <div>⌕</div>
              <h3>No Students Found</h3>
              <p>Try another search term or change your filters.</p>
            </div>
          `
          : ''
        }
      </section>
    `
  }

  // =====================================
  // ROOM MANAGEMENT
  // =====================================

  function renderRooms() {
    if (selectedRoom !== null) {
      const roomStudents = students.filter(
        student => student.room === selectedRoom
      )

      return `
        <div class="warden-page-heading">
          <div>
            <span class="warden-eyebrow">ROOM DETAILS</span>
            <h1>Room ${selectedRoom}</h1>
            <p>All students assigned to this room.</p>
          </div>

          <button
            type="button"
            id="backToRooms"
            class="warden-secondary-button"
          >
            ← Back to Rooms
          </button>
        </div>

        <section class="warden-stats-grid">
          <article class="warden-stat-card">
            <span class="warden-stat-icon blue">⌂</span>
            <span class="warden-stat-label">ROOM NUMBER</span>
            <strong>${selectedRoom}</strong>
            <small>Hostel Room</small>
          </article>

          <article class="warden-stat-card">
            <span class="warden-stat-icon green">♙</span>
            <span class="warden-stat-label">TOTAL STUDENTS</span>
            <strong>${roomStudents.length}</strong>
            <small>Assigned students</small>
          </article>
        </section>

        <section class="warden-card">
          <div class="warden-card-heading">
            <h2>Students in Room ${selectedRoom}</h2>
            <span>${roomStudents.length} Students</span>
          </div>

          ${roomStudents.length === 0
            ? `
              <div class="warden-empty-room">
                <div>⌂</div>
                <h3>No Students Assigned</h3>
                <p>No students are currently assigned to this room.</p>
              </div>
            `
            : `
              <div class="warden-table-wrap">
                <table class="warden-table">
                  <thead>
                    <tr>
                      <th>Student Name</th>
                      <th>Email</th>
                      <th>Mobile</th>
                      <th>Degree / Course</th>
                      <th>Academic Year</th>
                    </tr>
                  </thead>

                  <tbody>
                    ${roomStudents.map(student => `
                      <tr>
                        <td><strong>${safe(student.name)}</strong></td>
                        <td>${safe(display(student.email))}</td>
                        <td>${safe(display(student.mobile))}</td>
                        <td>${safe(display(student.course))}</td>
                        <td>${safe(display(student.year))}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            `
          }
        </section>
      `
    }

    const emptyRooms = rooms.filter(
      room => getOccupancy(room.roomNumber) === 0
    ).length

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">ACCOMMODATION</span>
          <h1>Room Management</h1>
          <p>Click any room to view its assigned students.</p>
        </div>

        <span class="warden-demo-tag">
          ${demoMode ? 'DEMO PREVIEW' : 'DATABASE CONNECTED'}
        </span>
      </div>

      <section class="warden-stats-grid">
        <article class="warden-stat-card">
          <span class="warden-stat-icon blue">⌂</span>
          <span class="warden-stat-label">TOTAL ROOMS</span>
          <strong>${rooms.length}</strong>
          <small>Registered rooms</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon green">♙</span>
          <span class="warden-stat-label">ASSIGNED STUDENTS</span>
          <strong>${getAssignedCount()}</strong>
          <small>Students with rooms</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon orange">!</span>
          <span class="warden-stat-label">EMPTY ROOMS</span>
          <strong>${emptyRooms}</strong>
          <small>No students assigned</small>
        </article>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Room Directory</h2>
          <span>${rooms.length} Rooms</span>
        </div>

        <p class="warden-muted">
          Room numbers 0–500 are created and managed by Super Admin.
        </p>

        <div class="warden-room-grid">
          ${rooms
            .slice()
            .sort((a, b) => a.roomNumber - b.roomNumber)
            .map(room => {
              const occupied = getOccupancy(room.roomNumber)

              return `
                <button
                  type="button"
                  class="warden-room-card warden-room-button"
                  data-open-room="${room.roomNumber}"
                >
                  <div class="warden-room-number">
                    ${room.roomNumber}
                  </div>

                  <strong>${occupied} Students</strong>

                  <span class="${
                    occupied > 0 ? 'room-available' : 'room-full'
                  }">
                    ${occupied > 0 ? 'Occupied' : 'Empty'}
                  </span>

                  <span class="room-view-text">
                    View Students →
                  </span>
                </button>
              `
            }).join('')}
        </div>
      </section>
    `
  }

  // =====================================
  // ATTENDANCE MANAGEMENT
  // =====================================

  function renderAttendance() {
    const selectedDate = attendanceFilters.date

    const records = students.map(student => {
      const record = getAttendanceRecord(student.id, selectedDate)

      return {
        student,
        record,
        status: record?.status || 'Not Marked'
      }
    })

    const presentCount = records.filter(
      item => item.status === 'Present'
    ).length

    const absentCount = records.filter(
      item => item.status === 'Absent'
    ).length

    const notMarkedCount = records.filter(
      item => item.status === 'Not Marked'
    ).length

    const search = attendanceFilters.search.toLowerCase()

    const filteredRecords = records.filter(item => {
      const student = item.student

      const searchableText = [
        student.name,
        student.id,
        student.email,
        student.mobile,
        student.course,
        student.room === null ? 'not assigned' : `room ${student.room}`
      ].join(' ').toLowerCase()

      const matchesSearch =
        !search || searchableText.includes(search)

      const matchesStatus =
        attendanceFilters.status === 'all' ||
        item.status === attendanceFilters.status

      return matchesSearch && matchesStatus
    })

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">DAILY RECORD</span>
          <h1>Attendance Monitoring</h1>
          <p>Review student attendance for your assigned hostel.</p>
        </div>

        <span class="warden-demo-tag">NOT CONNECTED</span>
      </div>

      <div class="warden-demo-banner">
        <span>ⓘ</span>
        Attendance records are not connected to the database yet.
        This section currently shows no live attendance data.
      </div>

      <section class="warden-card">
        <div class="warden-attendance-window">
          <div>
            <span>DAILY ATTENDANCE WINDOW</span>
            <strong>7:00 PM – 10:00 PM IST</strong>
          </div>

          <span class="warden-time-badge">Daily</span>
        </div>

        <div class="warden-card-heading">
          <h2>Attendance Records</h2>
          <span>${formatDate(selectedDate)}</span>
        </div>

        <form id="attendanceFilterForm" class="warden-student-filter-form">
          <div>
            <label for="attendanceDate">Select Attendance Date</label>

            <input
              type="date"
              id="attendanceDate"
              value="${safe(selectedDate)}"
              max="${getTodayISO()}"
              required
            >
          </div>

          <div>
            <label for="attendanceSearch">Search Student</label>

            <input
              type="search"
              id="attendanceSearch"
              value="${safe(attendanceFilters.search)}"
              placeholder="Name, ID, mobile or room..."
            >
          </div>

          <div>
            <label for="attendanceStatusFilter">Filter by Status</label>

            <select id="attendanceStatusFilter">
              <option value="all"
                ${attendanceFilters.status === 'all' ? 'selected' : ''}>
                All Statuses
              </option>

              <option value="Present"
                ${attendanceFilters.status === 'Present' ? 'selected' : ''}>
                Present
              </option>

              <option value="Absent"
                ${attendanceFilters.status === 'Absent' ? 'selected' : ''}>
                Absent
              </option>

              <option value="Not Marked"
                ${attendanceFilters.status === 'Not Marked' ? 'selected' : ''}>
                Not Marked
              </option>
            </select>
          </div>

          <div class="warden-filter-actions">
            <button type="submit" class="warden-primary-button">
              Apply Filters
            </button>

            <button
              type="button"
              id="clearAttendanceFilters"
              class="warden-secondary-button"
            >
              Clear Filters
            </button>
          </div>
        </form>
      </section>

      <section class="warden-stats-grid">
        <article class="warden-stat-card">
          <span class="warden-stat-icon green">✓</span>
          <span class="warden-stat-label">PRESENT</span>
          <strong>${presentCount}</strong>
          <small>Students present</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon orange">!</span>
          <span class="warden-stat-label">ABSENT</span>
          <strong>${absentCount}</strong>
          <small>Students absent</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon blue">◷</span>
          <span class="warden-stat-label">NOT MARKED</span>
          <strong>${notMarkedCount}</strong>
          <small>Attendance pending</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon purple">♙</span>
          <span class="warden-stat-label">TOTAL STUDENTS</span>
          <strong>${students.length}</strong>
          <small>Registered students</small>
        </article>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Student Attendance List</h2>
          <span>${filteredRecords.length} of ${students.length} Students</span>
        </div>

        <div class="warden-table-wrap">
          <table class="warden-table">
            <thead>
              <tr>
                <th>Student Details</th>
                <th>Room</th>
                <th>Course</th>
                <th>Attendance Status</th>
                <th>Marked Time</th>
              </tr>
            </thead>

            <tbody>
              ${filteredRecords.map(item => `
                <tr>
                  <td>
                    <strong>${safe(item.student.name)}</strong>
                    <br>
                    <span>${safe(item.student.id)}</span>
                  </td>

                  <td>${safe(getRoomLabel(item.student.room))}</td>
                  <td>${safe(display(item.student.course))}</td>

                  <td>
                    <span class="warden-attendance-status">
                      ${safe(item.status)}
                    </span>
                  </td>

                  <td>—</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>

        <p class="warden-demo-note">
          Live attendance will be integrated separately.
          No Present or Absent status is being invented here.
        </p>
      </section>
    `
  }

  // =====================================
  // NOTICE MANAGEMENT
  // =====================================

  function renderNotices() {
    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">COMMUNICATION</span>
          <h1>Notice Management</h1>
          <p>Publish announcements for your assigned hostel.</p>
        </div>

        <span class="warden-demo-tag">DEMO DATA</span>
      </div>

      <section class="warden-card">
        <h2>Create New Notice</h2>

        <form id="wardenNoticeForm" class="warden-form">
          <div>
            <label for="noticeTitle">Notice Title</label>

            <input
              id="noticeTitle"
              type="text"
              maxlength="120"
              placeholder="Enter notice title"
              required
            >
          </div>

          <div>
            <label for="noticeDescription">Notice Description</label>

            <textarea
              id="noticeDescription"
              rows="4"
              maxlength="1500"
              placeholder="Write notice details..."
              required
            ></textarea>
          </div>

          <label class="warden-important-option">
            <input id="noticeImportant" type="checkbox">
            <span>Mark as Important Notice</span>
          </label>

          <button type="submit" class="warden-primary-button">
            Publish Notice
          </button>
        </form>

        <div
          id="noticeMessage"
          class="warden-feedback"
          aria-live="polite"
        ></div>

        <p class="warden-demo-note">
          Notice publishing is still using temporary demo data.
        </p>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Published Notices</h2>
          <span>${notices.length} Notices</span>
        </div>

        ${[...notices]
          .sort((a, b) => Number(b.isImportant) - Number(a.isImportant))
          .map(notice => `
            <article class="warden-notice-item">
              <div>
                <div class="warden-notice-labels">
                  <span class="${
                    notice.isImportant
                      ? 'warden-important-tag'
                      : 'warden-general-tag'
                  }">
                    ${notice.isImportant ? 'IMPORTANT' : 'GENERAL'}
                  </span>

                  <span>
                    ${safe(notice.date || '')}
                    ·
                    ${safe(notice.time || '')}
                  </span>
                </div>

                <h3>${safe(notice.title)}</h3>
                <p>${safe(notice.description)}</p>
              </div>
            </article>
          `).join('')}

        ${notices.length === 0
          ? '<p class="warden-muted">No notices published.</p>'
          : ''
        }
      </section>
    `
  }

  // =====================================
  // COMPLAINT MANAGEMENT
  // =====================================

  function renderComplaints() {
    const activeComplaints = complaints.filter(
      item => item.status !== 'withdrawn'
    )

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">STUDENT SUPPORT</span>
          <h1>Complaint Management</h1>
          <p>Review and update student complaints.</p>
        </div>

        <span class="warden-demo-tag">DEMO DATA</span>
      </div>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Received Complaints</h2>
          <span>${activeComplaints.length} Complaints</span>
        </div>

        ${activeComplaints.length === 0
          ? '<p class="warden-muted">No complaints received yet.</p>'
          : activeComplaints.map(item => `
            <article class="warden-complaint-item">
              <div class="warden-complaint-top">
                <div>
                  <h3>${safe(item.title)}</h3>

                  <p>
                    ${safe(item.category)}
                    ·
                    ${safe(item.date)}
                  </p>
                </div>

                <span class="complaint-status status-${safe(item.status)}">
                  ${safe(
                    item.status === 'inProgress'
                      ? 'In Progress'
                      : item.status
                  )}
                </span>
              </div>

              <p class="warden-complaint-description">
                ${safe(item.description)}
              </p>

              ${item.closeRequested
                ? '<p class="warden-closure-alert">Student has requested complaint closure.</p>'
                : ''
              }

              <div class="warden-complaint-actions">
                ${item.status === 'pending' ? `
                  <button
                    type="button"
                    class="warden-secondary-button"
                    data-complaint-status="inProgress"
                    data-id="${safe(item.id)}"
                  >
                    Start Work
                  </button>
                ` : ''}

                ${item.status === 'pending' || item.status === 'inProgress' ? `
                  <button
                    type="button"
                    class="warden-primary-button"
                    data-complaint-status="resolved"
                    data-id="${safe(item.id)}"
                  >
                    Mark Resolved
                  </button>
                ` : ''}

                ${item.status === 'resolved'
                  ? '<span class="room-available">Resolved</span>'
                  : ''
                }
              </div>
            </article>
          `).join('')
        }

        <p class="warden-demo-note">
          Complaint records are still stored in temporary demo data.
        </p>
      </section>
    `
  }

  // =====================================
  // OVERVIEW
  // =====================================

  function renderOverview() {
    const pendingCount = complaints.filter(
      item => item.status === 'pending'
    ).length

    const importantCount = notices.filter(
      item => item.isImportant
    ).length

    const occupiedRooms = rooms.filter(
      room => getOccupancy(room.roomNumber) > 0
    ).length

    return `
      <div class="warden-page-heading">
        <div>
          <span class="warden-eyebrow">HOSTEL ADMINISTRATION</span>
          <h1>Welcome, ${safe(wardenName)}</h1>
          <p>Here is an overview of your hostel activities.</p>
        </div>

        <span class="warden-demo-tag">
          ${demoMode ? 'DEMO PREVIEW' : 'DATABASE CONNECTED'}
        </span>
      </div>

      <div class="warden-demo-banner">
        <span>ⓘ</span>
        ${demoMode
          ? 'You are viewing a sample Warden account.'
          : 'Student and room records are loaded from your assigned hostel database.'}
      </div>

      <section class="warden-stats-grid">
        <article class="warden-stat-card">
          <span class="warden-stat-icon blue">♙</span>
          <span class="warden-stat-label">STUDENTS</span>
          <strong>${students.length}</strong>
          <small>Registered students</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon purple">⌂</span>
          <span class="warden-stat-label">TOTAL ROOMS</span>
          <strong>${rooms.length}</strong>
          <small>Rooms in assigned hostel</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon orange">✉</span>
          <span class="warden-stat-label">PENDING COMPLAINTS</span>
          <strong>${pendingCount}</strong>
          <small>Demo records</small>
        </article>

        <article class="warden-stat-card">
          <span class="warden-stat-icon green">▤</span>
          <span class="warden-stat-label">IMPORTANT NOTICES</span>
          <strong>${importantCount}</strong>
          <small>Demo records</small>
        </article>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Room Overview</h2>
          <span>${occupiedRooms} Occupied Rooms</span>
        </div>

        <div class="warden-info-row">
          <span>Assigned Hostel</span>
          <strong>${safe(hostelName)}</strong>
        </div>

        <div class="warden-info-row">
          <span>Total Rooms</span>
          <strong>${rooms.length}</strong>
        </div>

        <div class="warden-info-row">
          <span>Students Assigned</span>
          <strong>${getAssignedCount()}</strong>
        </div>

        <div class="warden-info-row">
          <span>Students Not Assigned</span>
          <strong>${getUnassignedCount()}</strong>
        </div>

        <div class="warden-info-row">
          <span>Room Number Range</span>
          <strong>0 – 500</strong>
        </div>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Quick Actions</h2>
          <span>Manage your hostel</span>
        </div>

        <div class="warden-quick-grid">
          <button data-warden-page="students">
            <span>♙</span>
            <strong>Students</strong>
            <small>Add and assign students</small>
          </button>

          <button data-warden-page="rooms">
            <span>⌂</span>
            <strong>Rooms</strong>
            <small>Manage room details</small>
          </button>

          <button data-warden-page="attendance">
            <span>✓</span>
            <strong>Attendance</strong>
            <small>Review daily records</small>
          </button>

          <button data-warden-page="notices">
            <span>▤</span>
            <strong>Publish Notice</strong>
            <small>Share hostel updates</small>
          </button>

          <button data-warden-page="complaints">
            <span>✉</span>
            <strong>Complaints</strong>
            <small>Review student issues</small>
          </button>
        </div>
      </section>

      <section class="warden-card">
        <div class="warden-card-heading">
          <h2>Hostel Information</h2>
          <span>${demoMode ? 'Demo profile' : 'Assigned Hostel'}</span>
        </div>

        <div class="warden-info-row">
          <span>Assigned Hostel</span>
          <strong>${safe(hostelName)}</strong>
        </div>

        <div class="warden-info-row">
          <span>Attendance Timing</span>
          <strong>7:00 PM – 10:00 PM</strong>
        </div>

        <div class="warden-info-row">
          <span>Attendance Radius</span>
          <strong>150 Metres</strong>
        </div>
      </section>
    `
  }

  // =====================================
  // PAGE RENDERER
  // =====================================

  function renderPage() {
    if (activePage === 'students') return renderStudents()
    if (activePage === 'rooms') return renderRooms()
    if (activePage === 'attendance') return renderAttendance()
    if (activePage === 'notices') return renderNotices()
    if (activePage === 'complaints') return renderComplaints()

    return renderOverview()
  }

  // =====================================
  // MAIN DASHBOARD RENDER
  // =====================================

  function render() {
    if (loading) {
      app.innerHTML = `
        <main class="warden-app">
          <section class="warden-card">
            <h2>Loading Warden Dashboard...</h2>
            <p class="warden-muted">
              Loading assigned hostel and student records from Supabase.
            </p>
          </section>
        </main>
      `

      return
    }

    if (loadError) {
      app.innerHTML = `
        <main class="warden-app">
          <section class="warden-card">
            <h2>Unable to Load Warden Dashboard</h2>

            <p>${safe(loadError)}</p>

            <button
              type="button"
              id="retryWardenLoad"
              class="warden-primary-button"
            >
              Retry
            </button>

            <button
              type="button"
              id="wardenLogout"
              class="warden-secondary-button"
            >
              Logout
            </button>
          </section>
        </main>
      `

      document
        .querySelector('#retryWardenLoad')
        .addEventListener('click', loadData)

      document
        .querySelector('#wardenLogout')
        .addEventListener('click', onLogout)

      return
    }

    app.innerHTML = `
      <main class="warden-app">
        <aside class="warden-sidebar">
          <div class="warden-brand">
            <div class="warden-brand-icon">H</div>
            <span>HostelConnect</span>
          </div>

          <div class="warden-menu-label">
            WARDEN MENU
          </div>

          <nav class="warden-navigation">
            ${Object.entries(titles).map(([key, title]) => `
              <button
                class="warden-nav-item ${
                  activePage === key ? 'active' : ''
                }"
                data-warden-page="${key}"
              >
                <span>${({
                  overview: '⌂',
                  students: '♙',
                  rooms: '▦',
                  attendance: '✓',
                  notices: '▤',
                  complaints: '✉'
                })[key]}</span>

                ${title}
              </button>
            `).join('')}
          </nav>

          <div class="warden-sidebar-bottom">
            <div class="warden-user">
              <div class="warden-avatar">
                ${safe(wardenName.charAt(0).toUpperCase())}
              </div>

              <div>
                <strong>${safe(wardenName)}</strong>
                <span>${safe(hostelName)}</span>
              </div>
            </div>

            <button id="wardenLogout" class="warden-logout">
              ← Logout
            </button>
          </div>
        </aside>

        <section class="warden-main">
          <header class="warden-topbar">
            <div>
              <span>HOSTELCONNECT / WARDEN</span>
              <strong>${titles[activePage]}</strong>
            </div>

            <div class="warden-topbar-right">
              <span class="warden-demo-tag">
                ${demoMode ? 'DEMO PREVIEW' : 'LIVE DATABASE'}
              </span>

              <div class="warden-avatar">
                ${safe(wardenName.charAt(0).toUpperCase())}
              </div>
            </div>
          </header>

          <div class="warden-page-content">
            ${renderPage()}
          </div>

          <footer class="warden-footer">
            HostelConnect · Warden Portal
          </footer>
        </section>

        <nav class="warden-mobile-nav">
          ${[
            ['overview', '⌂', 'Home'],
            ['students', '♙', 'Students'],
            ['rooms', '▦', 'Rooms'],
            ['notices', '▤', 'Notices'],
            ['complaints', '✉', 'Issues']
          ].map(([key, icon, label]) => `
            <button
              data-warden-page="${key}"
              class="${activePage === key ? 'active' : ''}"
            >
              <span>${icon}</span>
              <small>${label}</small>
            </button>
          `).join('')}
        </nav>
      </main>
    `

    // =====================================
    // NAVIGATION
    // =====================================

    document.querySelectorAll('[data-warden-page]').forEach(button => {
      button.addEventListener('click', () => {
        activePage = button.dataset.wardenPage

        selectedRoom = null
        selectedStudentId = null
        editingStudentId = null

        render()
      })
    })

    // =====================================
    // STUDENT FILTERS
    // =====================================

    const studentFilterForm = document.querySelector('#studentFilterForm')

    if (studentFilterForm) {
      studentFilterForm.addEventListener('submit', event => {
        event.preventDefault()

        studentFilters.search = document
          .querySelector('#studentSearch')
          .value
          .trim()

        studentFilters.room = document
          .querySelector('#filterStudentRoom')
          .value

        studentFilters.course = document
          .querySelector('#filterStudentCourse')
          .value

        studentFilters.year = document
          .querySelector('#filterStudentYear')
          .value

        render()
      })
    }

    document
      .querySelector('#clearStudentFilters')
      ?.addEventListener('click', () => {
        studentFilters = {
          search: '',
          room: 'all',
          course: 'all',
          year: 'all'
        }

        render()
      })

    // =====================================
    // ATTENDANCE FILTERS
    // =====================================

    const attendanceFilterForm = document.querySelector('#attendanceFilterForm')

    if (attendanceFilterForm) {
      attendanceFilterForm.addEventListener('submit', event => {
        event.preventDefault()

        const date = document.querySelector('#attendanceDate').value

        if (!date || date > getTodayISO()) {
          window.alert('Please select a valid attendance date.')
          return
        }

        attendanceFilters.date = date

        attendanceFilters.search = document
          .querySelector('#attendanceSearch')
          .value
          .trim()

        attendanceFilters.status = document
          .querySelector('#attendanceStatusFilter')
          .value

        render()
      })
    }

    document
      .querySelector('#clearAttendanceFilters')
      ?.addEventListener('click', () => {
        attendanceFilters = {
          date: getTodayISO(),
          status: 'all',
          search: ''
        }

        render()
      })

    // =====================================
    // OPEN STUDENT PROFILE
    // =====================================

    document.querySelectorAll('[data-view-student]').forEach(button => {
      button.addEventListener('click', () => {
        selectedStudentId = button.dataset.viewStudent
        editingStudentId = null
        activePage = 'students'

        render()
      })
    })

    document
      .querySelector('#backToStudents')
      ?.addEventListener('click', () => {
        selectedStudentId = null
        editingStudentId = null

        render()
      })

    // =====================================
    // EDIT STUDENT
    // =====================================

    document
      .querySelector('#editStudentButton')
      ?.addEventListener('click', () => {
        editingStudentId = selectedStudentId
        render()
      })

    document
      .querySelector('#cancelStudentEdit')
      ?.addEventListener('click', () => {
        editingStudentId = null
        render()
      })

    // =====================================
    // CREATE STUDENT LOGIN AND SEND INVITATION
    // =====================================

    const createStudentLoginButton = document.querySelector(
      '#createStudentLogin'
    )

    if (createStudentLoginButton) {
      createStudentLoginButton.addEventListener('click', async () => {
        const student = students.find(
          item => item.id === selectedStudentId
        )

        if (!student || !student.databaseId) {
          showFeedback(
            'createStudentLoginMessage',
            'Student database record was not found. Reload the dashboard.',
            true
          )
          return
        }

        if (demoMode) {
          showFeedback(
            'createStudentLoginMessage',
            'Student login creation requires a real Warden account.',
            true
          )
          return
        }

        if (!student.email) {
          showFeedback(
            'createStudentLoginMessage',
            'Add a valid student email address before creating a login.',
            true
          )
          return
        }

        if (student.authUserId) {
          showFeedback(
            'createStudentLoginMessage',
            'This student already has a linked login account.',
            true
          )
          return
        }

        const confirmed = window.confirm(
          `Send a Student Login invitation?\n\nStudent: ${student.name}\nEmail: ${student.email}\n\nThe student will receive an email to set a password.`
        )

        if (!confirmed) return

        createStudentLoginButton.disabled = true
        createStudentLoginButton.textContent = 'Sending Invitation...'

        try {
          const { data, error } = await supabase.functions.invoke(
            'create-student-account',
            {
              body: {
                studentId: student.databaseId
              }
            }
          )

          if (error) {
            let message = error.message || 'Unable to send invitation.'

            if (error.context && typeof error.context.json === 'function') {
              try {
                const responseBody = await error.context.json()
                if (responseBody?.error) {
                  message = responseBody.error
                }
              } catch {
                // Keep the original function error message.
              }
            }

            throw new Error(message)
          }

          if (data?.error) {
            throw new Error(data.error)
          }

          if (data?.success !== true) {
            throw new Error('The server returned an unexpected response.')
          }

          window.alert(
            `Student invitation sent successfully.\n\nStudent: ${student.name}\nEmail: ${data.email || student.email}\n\nAsk the student to check their inbox and spam folder.`
          )

          await loadData()

          activePage = 'students'
          selectedStudentId = student.id
          editingStudentId = null

          render()

        } catch (error) {
          console.error('Student login invitation failed:', error)

          showFeedback(
            'createStudentLoginMessage',
            error.message || 'Unable to send Student Login invitation.',
            true
          )

          const currentButton = document.querySelector('#createStudentLogin')

          if (currentButton) {
            currentButton.disabled = false
            currentButton.textContent = '✉ Create Student Login & Send Invitation'
          }
        }
      })
    }

    // =====================================
    // SAVE UPDATED STUDENT DETAILS
    // =====================================

    const editStudentForm = document.querySelector('#editStudentForm')

    if (editStudentForm) {
      editStudentForm.addEventListener('submit', async event => {
        event.preventDefault()

        const student = students.find(
          item => item.id === editingStudentId
        )

        if (!student) return

        const name = document
          .querySelector('#editStudentName')
          .value
          .trim()

        const email = document
          .querySelector('#editStudentEmail')
          .value
          .trim()
          .toLowerCase()

        const mobile = document
          .querySelector('#editStudentMobile')
          .value
          .trim()

        const course = document
          .querySelector('#editStudentCourse')
          .value
          .trim()

        const year = document
          .querySelector('#editStudentYear')
          .value

        if (!name) {
          showFeedback(
            'editStudentMessage',
            'Student name is compulsory.',
            true
          )
          return
        }

        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          showFeedback(
            'editStudentMessage',
            'Enter a valid email address.',
            true
          )
          return
        }

        if (mobile && !/^[6-9]\d{9}$/.test(mobile)) {
          showFeedback(
            'editStudentMessage',
            'Enter a valid 10-digit Indian mobile number.',
            true
          )
          return
        }

        const duplicateEmail = email && students.some(
          item =>
            item.id !== student.id &&
            item.email?.toLowerCase() === email
        )

        if (duplicateEmail) {
          showFeedback(
            'editStudentMessage',
            'This email is already registered to another student.',
            true
          )
          return
        }

        if (demoMode) {
          student.name = name
          student.email = email
          student.mobile = mobile
          student.course = course
          student.year = year

          editingStudentId = null
          render()

          window.alert('Demo student details updated.')
          return
        }

        const submitButton = editStudentForm.querySelector(
          'button[type="submit"]'
        )

        submitButton.disabled = true
        submitButton.textContent = 'Saving...'

        try {
          const { data, error } = await supabase
            .from('students')
            .update({
              full_name: name,
              email: email || null,
              mobile: mobile || null,
              course: course || null,
              academic_year: year || null
            })
            .eq('id', student.databaseId)
            .eq('hostel_id', assignedHostel.id)
            .select('id')
            .maybeSingle()

          if (error) throw error

          if (!data) {
            throw new Error(
              'Student details were not updated. Check database permissions.'
            )
          }

          editingStudentId = null

          await loadData()

          activePage = 'students'
          selectedStudentId = student.id

          render()

        } catch (error) {
          console.error('Student update failed:', error)

          showFeedback(
            'editStudentMessage',
            error.message || 'Unable to update student record.',
            true
          )

          submitButton.disabled = false
          submitButton.textContent = 'Save Changes'
        }
      })
    }

    // =====================================
    // OPEN ROOM DETAILS
    // =====================================

    document.querySelectorAll('[data-open-room]').forEach(button => {
      button.addEventListener('click', () => {
        selectedRoom = Number(button.dataset.openRoom)
        activePage = 'rooms'

        render()
      })
    })

    document
      .querySelector('#backToRooms')
      ?.addEventListener('click', () => {
        selectedRoom = null
        render()
      })

    // =====================================
    // LOGOUT
    // =====================================

    document
      .querySelector('#wardenLogout')
      .addEventListener('click', onLogout)

    // =====================================
    // ADD STUDENT
    // =====================================

    const studentForm = document.querySelector('#addStudentForm')

    if (studentForm) {
      studentForm.addEventListener('submit', async event => {
        event.preventDefault()

        const name = document
          .querySelector('#studentName')
          .value
          .trim()

        const email = document
          .querySelector('#studentEmail')
          .value
          .trim()
          .toLowerCase()

        const mobile = document
          .querySelector('#studentMobile')
          .value
          .trim()

        const course = document
          .querySelector('#studentCourse')
          .value
          .trim()

        const year = document
          .querySelector('#studentYear')
          .value

        if (!name) {
          showFeedback(
            'studentMessage',
            'Student name is compulsory.',
            true
          )
          return
        }

        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          showFeedback(
            'studentMessage',
            'Enter a valid email address.',
            true
          )
          return
        }

        if (mobile && !/^[6-9]\d{9}$/.test(mobile)) {
          showFeedback(
            'studentMessage',
            'Enter a valid 10-digit Indian mobile number.',
            true
          )
          return
        }

        if (
          email &&
          students.some(student =>
            student.email?.toLowerCase() === email
          )
        ) {
          showFeedback(
            'studentMessage',
            'This email is already registered in this hostel.',
            true
          )
          return
        }

        if (demoMode) {
          students.unshift({
            id: `DEMO-${Date.now()}`,
            name,
            email,
            mobile,
            course,
            year,
            hostel: hostelName,
            room: null,
            wardenName,
            assignmentHistory: []
          })

          studentFilters = {
            search: '',
            room: 'all',
            course: 'all',
            year: 'all'
          }

          render()
          return
        }

        const submitButton = studentForm.querySelector(
          'button[type="submit"]'
        )

        submitButton.disabled = true
        submitButton.textContent = 'Saving Student...'

        try {
          const { data, error } = await supabase
            .from('students')
            .insert({
              full_name: name,
              email: email || null,
              mobile: mobile || null,
              course: course || null,
              academic_year: year || null,
              hostel_id: assignedHostel.id,
              room_number: null,
              auth_user_id: null
            })
            .select(`
              id,
              student_code
            `)
            .single()

          if (error) throw error

          studentFilters = {
            search: '',
            room: 'all',
            course: 'all',
            year: 'all'
          }

          await loadData()

          activePage = 'students'
          selectedStudentId = String(data.student_code || data.id)

          render()

          window.alert(
            `Student record created successfully.\nStudent ID: ${data.student_code || data.id}\n\nStudent Login Account has not been created yet.`
          )

        } catch (error) {
          console.error('Student registration failed:', error)

          showFeedback(
            'studentMessage',
            error.message || 'Unable to save student record.',
            true
          )

          submitButton.disabled = false
          submitButton.textContent = '+ Add Student'
        }
      })
    }

    // =====================================
    // ROOM ASSIGNMENT - SECURE DATABASE RPC
    // =====================================

    document.querySelectorAll('[data-assign-room]').forEach(button => {
      button.addEventListener('click', async () => {
        const student = students.find(
          item => item.id === button.dataset.assignRoom
        )

        if (!student) return

        if (demoMode) {
          window.alert('Room assignment requires a Warden login.')
          return
        }

        if (!student.databaseId) {
          window.alert('Student database ID is missing. Reload the dashboard.')
          return
        }

        const select = Array.from(
          document.querySelectorAll('.student-room-select')
        ).find(
          item => item.dataset.studentId === student.id
        )

        if (!select) return

        const selectedValue = select.value

        const newRoom = selectedValue === ''
          ? null
          : Number(selectedValue)

        if (
          newRoom !== null &&
          (
            !Number.isInteger(newRoom) ||
            newRoom < 0 ||
            newRoom > 500
          )
        ) {
          window.alert('Room number must be between 0 and 500.')
          return
        }

        if (
          newRoom !== null &&
          !rooms.some(room => room.roomNumber === newRoom)
        ) {
          window.alert(
            'This room does not exist in your assigned hostel.'
          )
          return
        }

        const previousRoom = student.room

        if (previousRoom === newRoom) {
          window.alert('The student is already assigned to this room.')
          return
        }

        const confirmed = window.confirm(
          `Confirm room assignment?\n\nStudent: ${student.name}\nFrom: ${getRoomLabel(previousRoom)}\nTo: ${getRoomLabel(newRoom)}`
        )

        if (!confirmed) return

        const reasonInput = window.prompt(
          'Enter reason for this room assignment or change:',
          previousRoom === null
            ? 'Initial room assignment'
            : 'Room changed by Warden'
        )

        if (reasonInput === null) return

        const reason = reasonInput.trim() ||
          'Room assignment updated by Warden'

        button.disabled = true
        button.textContent = 'Saving...'

        try {
          const { error } = await supabase.rpc(
            'assign_student_room',
            {
              p_student_id: student.databaseId,
              p_room_number: newRoom,
              p_reason: reason
            }
          )

          if (error) throw error

          student.assignmentHistory ||= []

          student.assignmentHistory.push({
            fromRoom: previousRoom,
            toRoom: newRoom,
            date: getDate(),
            time: getTime(),
            changedBy: wardenName,
            reason
          })

          roomHistory.set(
            student.databaseId,
            student.assignmentHistory
          )

          await loadData()

          activePage = 'students'
          selectedStudentId = student.id

          render()

          window.alert(
            `Room assignment saved successfully.\n\nStudent: ${student.name}\nAssigned Room: ${getRoomLabel(newRoom)}`
          )

        } catch (error) {
          console.error('Room assignment failed:', error)

          window.alert(
            `Unable to assign room.\n\n${error.message || 'Database operation failed.'}`
          )

          button.disabled = false
          button.textContent = 'Assign'
        }
      })
    })

    // =====================================
    // PUBLISH NOTICE - DEMO ONLY
    // =====================================

    const noticeForm = document.querySelector('#wardenNoticeForm')

    if (noticeForm) {
      noticeForm.addEventListener('submit', event => {
        event.preventDefault()

        const title = document
          .querySelector('#noticeTitle')
          .value
          .trim()

        const description = document
          .querySelector('#noticeDescription')
          .value
          .trim()

        const isImportant = document
          .querySelector('#noticeImportant')
          .checked

        if (!title || !description) return

        notices.unshift({
          id: createId(),
          title,
          description,
          date: getDate(),
          time: getTime(),
          type: isImportant ? 'Important' : 'General',
          isImportant
        })

        render()
      })
    }

    // =====================================
    // UPDATE COMPLAINT - DEMO ONLY
    // =====================================

    document.querySelectorAll('[data-complaint-status]').forEach(button => {
      button.addEventListener('click', () => {
        const complaint = complaints.find(
          item => item.id === button.dataset.id
        )

        if (!complaint) return

        const newStatus = button.dataset.complaintStatus

        if (
          !['inProgress', 'resolved'].includes(newStatus) ||
          !['pending', 'inProgress'].includes(complaint.status)
        ) {
          return
        }

        complaint.status = newStatus

        render()
      })
    })
  }

  // =====================================
  // START WARDEN DASHBOARD
  // =====================================

  loadData()
}