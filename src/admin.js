import { supabase } from './supabaseClient.js'

export function renderAdminDashboard(
  app,
  { onLogout = () => {}, adminProfile = null } = {}
) {
  let activePage = 'overview'

  let hostels = []
  let wardens = []
  let students = []
  let attendanceSettings = []

  let currentUserId = null
  let adminName = adminProfile?.full_name || 'Super Admin'

  let loading = true
  let loadError = ''

  let selectedSettingsHostelId = null

  let messages = {
    hostel: '',
    warden: '',
    settings: ''
  }

  const titles = {
    overview: 'Overview',
    hostels: 'Hostel Management',
    wardens: 'Warden Management',
    students: 'Student Management',
    settings: 'Attendance Settings'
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
    return value || 'Not Provided'
  }

  function showMessage(type, message, error = false) {
    messages[type] = {
      text: message,
      error
    }

    render()
  }

  function getMessage(type) {
    const message = messages[type]

    if (!message) return ''

    if (typeof message === 'string') return ''

    return `
      <div
        class="admin-feedback ${message.error ? 'error' : ''}"
        role="status"
        aria-live="polite"
      >
        ${safe(message.text)}
      </div>
    `
  }

  function getHostelName(hostelId) {
    return hostels.find(hostel => hostel.id === hostelId)?.name
      || 'Not Assigned'
  }

  function getWardenName(wardenId) {
    if (!wardenId) return 'Not Assigned'

    return wardens.find(warden => warden.id === wardenId)?.name
      || 'Assigned'
  }

  function getSettings(hostelId) {
    return attendanceSettings.find(
      setting => setting.hostel_id === hostelId
    ) || {
      start_time: '19:00:00',
      end_time: '22:00:00',
      radius_m: 150,
      accuracy_m: 50
    }
  }

  function formatTime(value) {
    return String(value || '').slice(0, 5)
  }

  function getTotalRooms() {
    return hostels.reduce(
      (total, hostel) => total + hostel.rooms,
      0
    )
  }

  function getTotalStudents() {
    return students.length
  }

  function getTotalWardens() {
    return wardens.length
  }


  // =====================================
  // LOAD DATABASE DATA
  // =====================================

  async function loadData() {

    loading = true
    loadError = ''

    render()

    try {

      // Use authenticated Super Admin profile
      // received from main.js.

      if (!adminProfile?.id) {
        throw new Error(
          'Admin profile is missing. Please sign in again.'
        )
      }

      currentUserId = adminProfile.id

      adminName = adminProfile.full_name || 'Super Admin'


      // Load all hostel records.

      const hostelResult = await supabase
        .from('hostels')
        .select(`
          id,
          name,
          hostel_type,
          address,
          photo_url,
          warden_user_id
        `)
        .order('name')

      if (hostelResult.error) throw hostelResult.error


      // Load all Warden profiles.

      const wardenResult = await supabase
        .from('profiles')
        .select('id, full_name, email, role')
        .eq('role', 'warden')
        .order('full_name')

      if (wardenResult.error) throw wardenResult.error


      // Load all Student records.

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
          room_number
        `)
        .order('full_name')

      if (studentResult.error) throw studentResult.error


      // Load Attendance Settings.

      const settingsResult = await supabase
        .from('attendance_settings')
        .select(`
          hostel_id,
          start_time,
          end_time,
          radius_m,
          accuracy_m,
          updated_at
        `)

      if (settingsResult.error) throw settingsResult.error


      // Prepare Warden list.

      wardens = (wardenResult.data || []).map(warden => ({
        id: warden.id,
        name: warden.full_name,
        email: warden.email,
        status: 'Active'
      }))


      // Prepare Student list.

      const rawStudents = studentResult.data || []


      // Count rooms for each Hostel.

      const roomCounts = await Promise.all(
        (hostelResult.data || []).map(async hostel => {

          const { count, error } = await supabase
            .from('rooms')
            .select('id', {
              count: 'exact',
              head: true
            })
            .eq('hostel_id', hostel.id)

          if (error) throw error

          return {
            hostelId: hostel.id,
            count: count || 0
          }
        })
      )


      const roomCountMap = new Map(
        roomCounts.map(item => [item.hostelId, item.count])
      )


      // Prepare Hostel list.

      hostels = (hostelResult.data || []).map(hostel => {

        const hostelStudents = rawStudents.filter(
          student => student.hostel_id === hostel.id
        )

        return {
          ...hostel,
          type: hostel.hostel_type,
          rooms: roomCountMap.get(hostel.id) || 0,
          students: hostelStudents.length,
          warden: getWardenName(hostel.warden_user_id)
        }
      })


      // Prepare final Student list.

      students = rawStudents.map(student => ({
        ...student,
        name: student.full_name,
        hostel: getHostelName(student.hostel_id),
        room: student.room_number
      }))


      attendanceSettings = settingsResult.data || []


      if (
        !selectedSettingsHostelId ||
        !hostels.some(
          hostel => hostel.id === selectedSettingsHostelId
        )
      ) {
        selectedSettingsHostelId = hostels[0]?.id || null
      }


      adminName = adminProfile?.full_name || 'Super Admin'

      loading = false

    } catch (error) {

      console.error('Admin database loading failed:', error)

      loading = false
      loadError = error.message || 'Unable to load database records.'

    }

    render()
  }


  // =====================================
  // OVERVIEW PAGE
  // =====================================

  function renderOverview() {

    return `
      <div class="admin-page-heading">

        <div>
          <span class="admin-eyebrow">SYSTEM ADMINISTRATION</span>
          <h1>Welcome, ${safe(adminName)}</h1>
          <p>Manage all hostels from one central platform.</p>
        </div>

        <span class="admin-demo-tag">
          CONNECTED TO DATABASE
        </span>

      </div>


      <section class="admin-stats-grid">

        <article class="admin-stat-card">
          <span class="admin-stat-icon blue">⌂</span>
          <span class="admin-stat-label">TOTAL HOSTELS</span>
          <strong>${hostels.length}</strong>
          <small>Registered hostels</small>
        </article>


        <article class="admin-stat-card">
          <span class="admin-stat-icon purple">♙</span>
          <span class="admin-stat-label">TOTAL STUDENTS</span>
          <strong>${getTotalStudents()}</strong>
          <small>Database records</small>
        </article>


        <article class="admin-stat-card">
          <span class="admin-stat-icon orange">♟</span>
          <span class="admin-stat-label">TOTAL WARDENS</span>
          <strong>${getTotalWardens()}</strong>
          <small>Registered Warden accounts</small>
        </article>


        <article class="admin-stat-card">
          <span class="admin-stat-icon green">▦</span>
          <span class="admin-stat-label">TOTAL ROOMS</span>
          <strong>${getTotalRooms()}</strong>
          <small>Across all hostels</small>
        </article>

      </section>


      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Hostel Overview</h2>

          <button
            class="admin-link-button"
            data-admin-page="hostels"
          >
            Manage Hostels →
          </button>

        </div>


        ${hostels.length === 0
          ? '<p class="admin-demo-note">No hostels registered yet.</p>'
          : `
            <div class="admin-overview-hostels">

              ${hostels.map(hostel => `

                <div class="admin-overview-hostel">

                  <div class="admin-overview-icon">⌂</div>

                  <div>
                    <strong>${safe(hostel.name)}</strong>
                    <p>
                      ${hostel.students} Students · ${hostel.rooms} Rooms
                    </p>
                  </div>

                  <span>${safe(hostel.type)}</span>

                </div>

              `).join('')}

            </div>
          `
        }

      </section>


      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Administration Shortcuts</h2>
        </div>


        <div class="admin-quick-grid">

          <button data-admin-page="hostels">
            <span>⌂</span>
            <strong>Hostel Management</strong>
            <small>Add and manage hostels</small>
          </button>


          <button data-admin-page="wardens">
            <span>♟</span>
            <strong>Warden Management</strong>
            <small>Assign Warden accounts</small>
          </button>


          <button data-admin-page="students">
            <span>♙</span>
            <strong>Student Directory</strong>
            <small>View student records</small>
          </button>


          <button data-admin-page="settings">
            <span>⚙</span>
            <strong>Attendance Settings</strong>
            <small>Configure hostel policies</small>
          </button>

        </div>

      </section>


      <p class="admin-demo-note">
        Information is loaded from your Supabase database.
      </p>
    `
  }


  // =====================================
  // HOSTEL MANAGEMENT
  // =====================================

  function renderHostels() {

    return `
      <div class="admin-page-heading">

        <div>
          <span class="admin-eyebrow">HOSTEL CONTROL</span>
          <h1>Hostel Management</h1>
          <p>Add and manage all hostels in the institution.</p>
        </div>

      </div>


      <section class="admin-card">

        <h2>Add New Hostel</h2>

        <form id="adminHostelForm" class="admin-form">

          <div>
            <label for="newHostelName">Hostel Name</label>

            <input
              id="newHostelName"
              type="text"
              maxlength="100"
              placeholder="Enter hostel name"
              required
            >
          </div>


          <div>
            <label for="newHostelType">Hostel Type</label>

            <select id="newHostelType" required>
              <option value="">Select type</option>
              <option value="Boys">Boys Hostel</option>
              <option value="Girls">Girls Hostel</option>
            </select>
          </div>


          <div>
            <label for="newHostelAddress">
              Hostel Address (Optional)
            </label>

            <input
              id="newHostelAddress"
              type="text"
              maxlength="250"
              placeholder="Enter hostel address"
            >
          </div>


          <button
            type="submit"
            class="admin-primary-button"
          >
            + Add Hostel
          </button>

        </form>


        ${getMessage('hostel')}


        <p class="admin-demo-note">
          Room Numbers 0–500 will be created automatically for each new hostel.
        </p>

      </section>



      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Registered Hostels</h2>
          <span>${hostels.length} Hostels</span>
        </div>


        ${hostels.length === 0
          ? '<p class="admin-demo-note">No hostels found.</p>'
          : `
            <div class="admin-hostel-grid">

              ${hostels.map(hostel => `

                <article class="admin-hostel-item">

                  <div class="admin-hostel-icon">⌂</div>

                  <div class="admin-hostel-type">
                    ${safe(hostel.type)} HOSTEL
                  </div>

                  <h3>${safe(hostel.name)}</h3>

                  <p>
                    ${hostel.rooms} Rooms ·
                    ${hostel.students} Students
                  </p>

                  <div class="admin-hostel-warden">
                    Warden:
                    <strong>${safe(hostel.warden)}</strong>
                  </div>

                  <div class="admin-hostel-warden">
                    Address:
                    <strong>${safe(hostel.address || 'Not Provided')}</strong>
                  </div>

                  <div class="admin-hostel-warden">
                    Attendance Radius:
                    <strong>
                      ${getSettings(hostel.id).radius_m} metres
                    </strong>
                  </div>

                </article>

              `).join('')}

            </div>
          `
        }

      </section>
    `
  }


  // =====================================
  // WARDEN MANAGEMENT
  // =====================================

  function renderWardens() {

    const unassignedWardens = wardens.filter(warden =>
      !hostels.some(hostel => hostel.warden_user_id === warden.id)
    )

    return `
      <div class="admin-page-heading">

        <div>
          <span class="admin-eyebrow">STAFF MANAGEMENT</span>
          <h1>Warden Management</h1>
          <p>Assign registered Warden accounts to hostels.</p>
        </div>

      </div>


      <section class="admin-card">

        <h2>Assign Warden to Hostel</h2>


        <form id="adminWardenForm" class="admin-form">

          <div>
            <label for="newWardenName">Warden Full Name</label>

            <input
              id="newWardenName"
              type="text"
              maxlength="100"
              placeholder="Enter Warden name"
              required
            >
          </div>


          <div>
            <label for="newWardenEmail">Registered Warden Email</label>

            <input
              id="newWardenEmail"
              type="email"
              maxlength="150"
              placeholder="warden@example.com"
              required
            >
          </div>


          <div>
            <label for="assignWardenHostel">Assign Hostel</label>

            <select id="assignWardenHostel" required>

              <option value="">Select hostel</option>

              ${hostels.map(hostel => `
                <option value="${safe(hostel.id)}">
                  ${safe(hostel.name)}
                  ${hostel.warden_user_id ? '(Already Assigned)' : ''}
                </option>
              `).join('')}

            </select>
          </div>


          <button
            type="submit"
            class="admin-primary-button"
          >
            Assign Warden
          </button>

        </form>


        ${getMessage('warden')}


        <p class="admin-demo-note">
          First create the Warden's login account in Supabase Authentication.
          Then enter the same registered email here to assign the account.
        </p>

      </section>



      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Warden Directory</h2>
          <span>${wardens.length} Wardens</span>
        </div>


        <div class="admin-table-wrap">

          <table class="admin-table">

            <thead>
              <tr>
                <th>Warden</th>
                <th>Email</th>
                <th>Assigned Hostel</th>
                <th>Status</th>
              </tr>
            </thead>


            <tbody>

              ${wardens.map(warden => {

                const assignedHostel = hostels.find(
                  hostel => hostel.warden_user_id === warden.id
                )

                return `
                  <tr>

                    <td>
                      <strong>${safe(warden.name)}</strong>
                    </td>

                    <td>${safe(warden.email)}</td>

                    <td>
                      ${safe(assignedHostel?.name || 'Not Assigned')}
                    </td>

                    <td>
                      <span class="admin-active-status">
                        ${assignedHostel ? 'Assigned' : 'Unassigned'}
                      </span>
                    </td>

                  </tr>
                `

              }).join('')}

            </tbody>

          </table>

        </div>


        ${wardens.length === 0
          ? '<p class="admin-demo-note">No Warden accounts found.</p>'
          : ''
        }

      </section>



      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Hostel Assignment Status</h2>
        </div>


        ${hostels.map(hostel => `

          <div class="admin-setting-row">

            <span>${safe(hostel.name)}</span>

            <strong>
              ${safe(hostel.warden)}
            </strong>

          </div>

        `).join('')}

      </section>
    `
  }


  // =====================================
  // STUDENT MANAGEMENT
  // =====================================

  function renderStudents() {

    return `
      <div class="admin-page-heading">

        <div>
          <span class="admin-eyebrow">STUDENT DIRECTORY</span>
          <h1>All Students</h1>
          <p>View student records across all hostels.</p>
        </div>

      </div>


      <section class="admin-stats-grid">

        <article class="admin-stat-card">
          <span class="admin-stat-icon purple">♙</span>
          <span class="admin-stat-label">TOTAL STUDENTS</span>
          <strong>${students.length}</strong>
          <small>Database records</small>
        </article>


        <article class="admin-stat-card">
          <span class="admin-stat-icon blue">⌂</span>
          <span class="admin-stat-label">TOTAL HOSTELS</span>
          <strong>${hostels.length}</strong>
          <small>Registered hostels</small>
        </article>

      </section>



      <section class="admin-card">

        <div class="admin-card-heading">
          <h2>Student Records</h2>
          <span>${students.length} Students</span>
        </div>


        <div class="admin-table-wrap">

          <table class="admin-table">

            <thead>
              <tr>
                <th>Student</th>
                <th>Student ID</th>
                <th>Email</th>
                <th>Hostel</th>
                <th>Room</th>
                <th>Course</th>
                <th>Year</th>
              </tr>
            </thead>


            <tbody>

              ${students.map(student => `

                <tr>

                  <td>
                    <strong>${safe(student.name)}</strong>
                  </td>

                  <td>${safe(student.student_code)}</td>

                  <td>${safe(student.email || 'Not Provided')}</td>

                  <td>${safe(student.hostel)}</td>

                  <td>
                    ${student.room === null
                      ? 'Not Assigned'
                      : `Room ${student.room}`
                    }
                  </td>

                  <td>${safe(student.course || 'Not Provided')}</td>

                  <td>
                    ${safe(student.academic_year || 'Not Provided')}
                  </td>

                </tr>

              `).join('')}

            </tbody>

          </table>

        </div>


        ${students.length === 0
          ? '<p class="admin-demo-note">No Student records found.</p>'
          : ''
        }

        <p class="admin-demo-note">
          Student creation and room assignment are managed through the Warden
          or Super Admin. This page currently displays database records.
        </p>

      </section>
    `
  }


  // =====================================
  // ATTENDANCE SETTINGS
  // =====================================

  function renderSettings() {

    const selectedHostel = hostels.find(
      hostel => hostel.id === selectedSettingsHostelId
    )

    if (!selectedHostel) {

      return `
        <div class="admin-page-heading">
          <h1>Attendance Settings</h1>
        </div>

        <section class="admin-card">
          <p>No hostel available. Create a hostel first.</p>
        </section>
      `
    }


    const settings = getSettings(selectedHostel.id)

    return `
      <div class="admin-page-heading">

        <div>
          <span class="admin-eyebrow">SYSTEM CONFIGURATION</span>
          <h1>Attendance Settings</h1>
          <p>Configure attendance policy separately for each hostel.</p>
        </div>

      </div>


      <section class="admin-card">

        <h2>Select Hostel</h2>

        <div class="admin-form">

          <div>
            <label for="settingsHostel">
              Select Hostel
            </label>

            <select id="settingsHostel">

              ${hostels.map(hostel => `
                <option
                  value="${safe(hostel.id)}"
                  ${hostel.id === selectedSettingsHostelId ? 'selected' : ''}
                >
                  ${safe(hostel.name)}
                </option>
              `).join('')}

            </select>
          </div>

        </div>

      </section>



      <section class="admin-card">

        <h2>Attendance Policy</h2>

        <p class="admin-demo-note">
          Settings for ${safe(selectedHostel.name)}
        </p>


        <form id="adminAttendanceForm" class="admin-form">

          <div>
            <label for="attendanceStart">
              Attendance Start Time
            </label>

            <input
              id="attendanceStart"
              type="time"
              value="${safe(formatTime(settings.start_time))}"
              required
            >
          </div>


          <div>
            <label for="attendanceEnd">
              Attendance End Time
            </label>

            <input
              id="attendanceEnd"
              type="time"
              value="${safe(formatTime(settings.end_time))}"
              required
            >
          </div>


          <div>
            <label for="attendanceRadius">
              Hostel Radius (metres)
            </label>

            <input
              id="attendanceRadius"
              type="number"
              min="50"
              max="1000"
              value="${settings.radius_m}"
              required
            >
          </div>


          <div>
            <label for="attendanceAccuracy">
              Maximum GPS Accuracy (metres)
            </label>

            <input
              id="attendanceAccuracy"
              type="number"
              min="10"
              max="100"
              value="${settings.accuracy_m}"
              required
            >
          </div>


          <button
            type="submit"
            class="admin-primary-button"
          >
            Save Attendance Settings
          </button>

        </form>


        ${getMessage('settings')}

      </section>



      <section class="admin-card">

        <h2>Room Configuration</h2>

        <div class="admin-setting-row">
          <span>Minimum Room Number</span>
          <strong>0</strong>
        </div>

        <div class="admin-setting-row">
          <span>Maximum Room Number</span>
          <strong>500</strong>
        </div>

        <div class="admin-setting-row">
          <span>Rooms in this Hostel</span>
          <strong>${selectedHostel.rooms}</strong>
        </div>

        <div class="admin-setting-row">
          <span>Hostel-wise Room Numbers</span>
          <strong>Enabled</strong>
        </div>

      </section>
    `
  }


  // =====================================
  // PAGE SELECTOR
  // =====================================

  function renderPage() {

    if (activePage === 'hostels') return renderHostels()
    if (activePage === 'wardens') return renderWardens()
    if (activePage === 'students') return renderStudents()
    if (activePage === 'settings') return renderSettings()

    return renderOverview()
  }


  // =====================================
  // MAIN RENDER
  // =====================================

  function render() {

    if (loading) {

      app.innerHTML = `
        <main class="admin-app">
          <section class="admin-card">
            <h2>Loading Super Admin Dashboard...</h2>
            <p class="admin-demo-note">
              Connecting to HostelConnect Database.
            </p>
          </section>
        </main>
      `

      return
    }


    if (loadError) {

      app.innerHTML = `
        <main class="admin-app">
          <section class="admin-card">

            <h2>Unable to Load Admin Dashboard</h2>

            <p>${safe(loadError)}</p>

            <button
              type="button"
              id="retryAdminLoad"
              class="admin-primary-button"
            >
              Retry
            </button>

            <button
              type="button"
              id="adminLogout"
              class="admin-logout"
            >
              Logout
            </button>

          </section>
        </main>
      `

      document
        .querySelector('#retryAdminLoad')
        .addEventListener('click', loadData)

      document
        .querySelector('#adminLogout')
        .addEventListener('click', onLogout)

      return
    }


    app.innerHTML = `
      <main class="admin-app">

        <aside class="admin-sidebar">

          <div class="admin-brand">
            <div class="admin-brand-icon">H</div>
            <span>HostelConnect</span>
          </div>


          <div class="admin-menu-label">
            SUPER ADMIN MENU
          </div>


          <nav class="admin-navigation">

            ${Object.entries(titles).map(([key, title]) => `

              <button
                class="admin-nav-item ${
                  activePage === key ? 'active' : ''
                }"
                data-admin-page="${key}"
              >

                <span>${({
                  overview: '⌂',
                  hostels: '▦',
                  wardens: '♟',
                  students: '♙',
                  settings: '⚙'
                })[key]}</span>

                ${title}

              </button>

            `).join('')}

          </nav>



          <div class="admin-sidebar-bottom">

            <div class="admin-user">

              <div class="admin-avatar">
                ${safe(adminName.charAt(0).toUpperCase())}
              </div>

              <div>
                <strong>${safe(adminName)}</strong>
                <span>Super Admin</span>
              </div>

            </div>


            <button
              id="adminLogout"
              class="admin-logout"
            >
              ← Logout
            </button>

          </div>

        </aside>



        <section class="admin-main">

          <header class="admin-topbar">

            <div>
              <span>HOSTELCONNECT / SUPER ADMIN</span>
              <strong>${titles[activePage]}</strong>
            </div>

            <div class="admin-topbar-right">

              <span class="admin-demo-tag">
                DATABASE CONNECTED
              </span>

              <div class="admin-avatar">
                ${safe(adminName.charAt(0).toUpperCase())}
              </div>

            </div>

          </header>


          <div class="admin-page-content">
            ${renderPage()}
          </div>


          <footer class="admin-footer">
            HostelConnect · Super Admin Portal
          </footer>

        </section>



        <nav class="admin-mobile-nav">

          ${[
            ['overview', '⌂', 'Home'],
            ['hostels', '▦', 'Hostels'],
            ['wardens', '♟', 'Wardens'],
            ['students', '♙', 'Students'],
            ['settings', '⚙', 'Settings']
          ].map(([key, icon, label]) => `

            <button
              data-admin-page="${key}"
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

    document.querySelectorAll('[data-admin-page]').forEach(button => {

      button.addEventListener('click', () => {

        activePage = button.dataset.adminPage

        messages = {
          hostel: '',
          warden: '',
          settings: ''
        }

        render()

      })

    })


    // =====================================
    // LOGOUT
    // =====================================

    document
      .querySelector('#adminLogout')
      .addEventListener('click', onLogout)


    // =====================================
    // ADD HOSTEL
    // =====================================

    const hostelForm = document.querySelector('#adminHostelForm')

    if (hostelForm) {

      hostelForm.addEventListener('submit', async event => {

        event.preventDefault()

        const name = document
          .querySelector('#newHostelName')
          .value
          .trim()

        const type = document
          .querySelector('#newHostelType')
          .value

        const address = document
          .querySelector('#newHostelAddress')
          .value
          .trim()


        if (!name || !type) {

          showMessage(
            'hostel',
            'Please enter the hostel name and type.',
            true
          )

          return
        }


        const submitButton = hostelForm.querySelector(
          'button[type="submit"]'
        )

        submitButton.disabled = true
        submitButton.textContent = 'Saving...'


        try {

          const { error } = await supabase.rpc(
            'create_hostel_with_rooms',
            {
              p_name: name,
              p_hostel_type: type,
              p_address: address || null
            }
          )

          if (error) throw error


          await loadData()

          messages.hostel = {
            text: 'Hostel created successfully. Rooms 0–500 are ready.',
            error: false
          }

          activePage = 'hostels'

          render()

        } catch (error) {

          console.error('Hostel creation failed:', error)

          messages.hostel = {
            text: error.message || 'Unable to create hostel.',
            error: true
          }

          render()

        }

      })

    }


    // =====================================
    // ASSIGN WARDEN
    // =====================================

    const wardenForm = document.querySelector('#adminWardenForm')

    if (wardenForm) {

      wardenForm.addEventListener('submit', async event => {

        event.preventDefault()

        const name = document
          .querySelector('#newWardenName')
          .value
          .trim()

        const email = document
          .querySelector('#newWardenEmail')
          .value
          .trim()
          .toLowerCase()

        const hostelId = document
          .querySelector('#assignWardenHostel')
          .value


        if (!name || !email || !hostelId) {

          showMessage(
            'warden',
            'Please complete all fields.',
            true
          )

          return
        }


        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {

          showMessage(
            'warden',
            'Enter a valid Warden email address.',
            true
          )

          return
        }


        const submitButton = wardenForm.querySelector(
          'button[type="submit"]'
        )

        submitButton.disabled = true
        submitButton.textContent = 'Assigning...'


        try {

          const { error } = await supabase.rpc(
            'assign_warden_to_hostel',
            {
              p_email: email,
              p_hostel_id: hostelId,
              p_full_name: name
            }
          )

          if (error) throw error


          await loadData()

          messages.warden = {
            text: 'Warden successfully assigned to the selected hostel.',
            error: false
          }

          activePage = 'wardens'

          render()

        } catch (error) {

          console.error('Warden assignment failed:', error)

          messages.warden = {
            text: error.message || 'Unable to assign Warden.',
            error: true
          }

          render()

        }

      })

    }


    // =====================================
    // CHANGE SETTINGS HOSTEL
    // =====================================

    const settingsHostelSelect = document.querySelector('#settingsHostel')

    if (settingsHostelSelect) {

      settingsHostelSelect.addEventListener('change', () => {

        selectedSettingsHostelId = settingsHostelSelect.value

        messages.settings = ''

        render()

      })

    }


    // =====================================
    // SAVE ATTENDANCE SETTINGS
    // =====================================

    const settingsForm = document.querySelector('#adminAttendanceForm')

    if (settingsForm) {

      settingsForm.addEventListener('submit', async event => {

        event.preventDefault()

        const start = document.querySelector('#attendanceStart').value
        const end = document.querySelector('#attendanceEnd').value

        const radius = Number(
          document.querySelector('#attendanceRadius').value
        )

        const accuracy = Number(
          document.querySelector('#attendanceAccuracy').value
        )


        if (
          !selectedSettingsHostelId ||
          !start ||
          !end ||
          start >= end ||
          !Number.isInteger(radius) ||
          radius < 50 ||
          radius > 1000 ||
          !Number.isInteger(accuracy) ||
          accuracy < 10 ||
          accuracy > 100
        ) {

          showMessage(
            'settings',
            'Please enter valid attendance settings.',
            true
          )

          return
        }


        const submitButton = settingsForm.querySelector(
          'button[type="submit"]'
        )

        submitButton.disabled = true
        submitButton.textContent = 'Saving...'


        try {

          const { error } = await supabase
            .from('attendance_settings')
            .upsert(
              {
                hostel_id: selectedSettingsHostelId,
                start_time: start,
                end_time: end,
                radius_m: radius,
                accuracy_m: accuracy,
                updated_by: currentUserId,
                updated_at: new Date().toISOString()
              },
              {
                onConflict: 'hostel_id'
              }
            )

          if (error) throw error


          await loadData()

          messages.settings = {
            text: 'Attendance settings saved successfully.',
            error: false
          }

          activePage = 'settings'

          render()

        } catch (error) {

          console.error('Settings update failed:', error)

          messages.settings = {
            text: error.message || 'Unable to save attendance settings.',
            error: true
          }

          render()

        }

      })

    }

  }


  // =====================================
  // START ADMIN DASHBOARD
  // =====================================

  loadData()
}