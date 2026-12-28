import './style.css'

import { renderWardenDashboard } from './warden.js'
import { renderAdminDashboard } from './admin.js'
import { loginUser, logoutUser } from './authService.js'
import { supabase } from './supabaseClient.js'

import {
  students as demoStudents,
  getDemoStudent,
  setDemoStudent
} from './demoData.js'

const app = document.querySelector('#app')

// ========================================
// SHARED DEMO DATA
// ========================================

let attendanceMarked = false
let attendanceLocationMessage = ''
let attendanceLocationRequestInProgress = false

const complaints = []

const notices = [
  {
    id: 'notice_01',
    title: 'Important: Hostel Notice',
    description: 'All students are requested to check the latest hostel announcements regularly.',
    date: 'Today',
    time: '07:00 PM',
    type: 'Announcement',
    isImportant: true
  },
  {
    id: 'notice_02',
    title: 'Welcome to HostelConnect',
    description: 'Your hostel updates and services will appear here.',
    date: 'Today',
    time: '06:00 PM',
    type: 'General',
    isImportant: false
  }
]

// ========================================
// AUTHENTICATED ACCOUNT STATE
// ========================================

let activeAuthUser = null
let activeAuthProfile = null
let authenticatedStudent = null

// Capture the email-link action before Supabase processes and cleans the URL.
const initialAuthFlowType = (() => {
  const hashParams = new URLSearchParams(
    window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash
  )

  const queryParams = new URLSearchParams(window.location.search)

  return (
    hashParams.get('type') ||
    queryParams.get('type') ||
    queryParams.get('auth_action') ||
    ''
  ).toLowerCase()
})()

function isPasswordSetupFlow(user) {
  const metadata = user?.user_metadata || {}

  const isInviteOrRecoveryLink = [
    'invite',
    'recovery'
  ].includes(initialAuthFlowType)

  const firstLoginForInvitedStudent =
    metadata.role === 'student' &&
    metadata.password_initialized !== true &&
    Boolean(user?.invited_at)

  return isInviteOrRecoveryLink || firstLoginForInvitedStudent
}

// ========================================
// COMMON HELPER FUNCTIONS
// ========================================

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char])
}

function getCurrentDate() {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata'
  }).format(new Date())
}

function getCurrentTime() {
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata'
  }).format(new Date())
}

function getIndiaTimeMinutes() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Kolkata'
  }).formatToParts(new Date())

  const hour = Number(parts.find(p => p.type === 'hour').value)
  const minute = Number(parts.find(p => p.type === 'minute').value)

  return hour * 60 + minute
}

function isAttendanceTimeOpen() {
  const currentMinutes = getIndiaTimeMinutes()

  return currentMinutes >= 19 * 60 &&
         currentMinutes < 22 * 60
}

function createId() {
  if (window.crypto?.randomUUID) {
    return window.crypto.randomUUID()
  }

  return `${Date.now()}_${Math.random().toString(36).slice(2)}`
}

// ========================================
// CURRENT STUDENT
// ========================================

function getCurrentStudent() {
  return authenticatedStudent || getDemoStudent()
}

// ========================================
// STUDENT GPS LOCATION CHECK
// ========================================

function requestAttendanceLocation(button) {

  if (!isAttendanceTimeOpen()) {
    window.alert(
      'Attendance is available only from 7:00 PM to 10:00 PM IST.'
    )
    return
  }

  if (attendanceMarked) {
    window.alert(
      'Attendance is already marked in this demo session.'
    )
    return
  }

  if (attendanceLocationRequestInProgress) return

  function showMessage(message) {
    attendanceLocationMessage = message

    const currentMessageBox = document.querySelector(
      '#attendanceLocationMessage'
    )

    if (currentMessageBox) {
      currentMessageBox.textContent = message
    }
  }

  function restoreButton() {
    attendanceLocationRequestInProgress = false

    if (!button.isConnected) return

    button.disabled = !isAttendanceTimeOpen() || attendanceMarked

    button.textContent = attendanceMarked
      ? 'Attendance Marked ✓'
      : isAttendanceTimeOpen()
        ? 'Mark My Attendance'
        : 'Attendance Currently Closed'
  }

  if (!window.isSecureContext || !navigator.geolocation) {
    showMessage(
      'GPS is unavailable. Open HostelConnect over HTTPS (or localhost) and allow location access.'
    )
    return
  }

  attendanceLocationRequestInProgress = true

  button.disabled = true
  button.textContent = 'Checking Location...'

  showMessage(
    'Requesting your location. Please allow location access when your browser asks.'
  )

  navigator.geolocation.getCurrentPosition(

    position => {

      restoreButton()

      if (!isAttendanceTimeOpen()) {
        showMessage(
          'The attendance window has closed. No attendance was saved.'
        )
        return
      }

      const accuracy = Number(position.coords.accuracy)

      if (!Number.isFinite(accuracy)) {
        showMessage(
          'GPS accuracy could not be determined. Please try again.'
        )
        return
      }

      if (accuracy > 50) {
        showMessage(
          `GPS accuracy is approximately ${Math.round(accuracy)} metres. The required accuracy is 50 metres or better. Try again in an open area. No attendance was saved.`
        )
        return
      }

      showMessage(
        `Location captured with approximately ${Math.round(accuracy)} metres accuracy. This is only a GPS check: attendance has NOT been saved. Hostel-radius (150m) and once-per-day checks require backend verification.`
      )
    },

    error => {

      restoreButton()

      let errorMessage = 'Unable to get your location. Please try again.'

      if (error.code === error.PERMISSION_DENIED) {
        errorMessage = 'Location permission was denied. Allow location access in your browser settings and try again.'
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        errorMessage = 'Your location is currently unavailable. Check GPS/location services and try again.'
      } else if (error.code === error.TIMEOUT) {
        errorMessage = 'Location request timed out. Move to an open area and try again.'
      }

      showMessage(`${errorMessage} No attendance was saved.`)
    },

    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    }
  )
}

// ========================================
// IMPORTANT NOTICE
// ========================================

function renderImportantNotices() {
  const importantNotices = notices.filter(
    notice => notice.isImportant
  )

  if (importantNotices.length === 0) {
    return ''
  }

  return `
    <section class="important-notice-section">

      <div class="important-notice-heading">

        <span class="important-label">
          ⚠ IMPORTANT NOTICE
        </span>

        <span class="important-subtitle">
          From your hostel warden
        </span>

      </div>

      ${importantNotices.map(notice => `
        <article class="important-notice-card">

          <div class="important-notice-icon">!</div>

          <div class="important-notice-content">

            <h3>${escapeHTML(notice.title)}</h3>

            <p>${escapeHTML(notice.description)}</p>

            <span>
              ${escapeHTML(notice.date || '')}
              ·
              ${escapeHTML(notice.time || '')}
            </span>

          </div>

        </article>
      `).join('')}

    </section>
  `
}

// ========================================
// LOGIN SCREEN
// ========================================

function renderLogin() {

  app.innerHTML = `

    <main class="auth-layout">

      <section class="brand-panel">

        <div class="brand-logo">
          <div class="logo-icon">H</div>
          <span>HostelConnect</span>
        </div>


        <div class="brand-content">

          <div class="welcome-tag">
            <span class="live-dot"></span>
            SMART HOSTEL MANAGEMENT
          </div>

          <h1>
            Your hostel life,<br>
            <span>connected.</span>
          </h1>

          <p class="brand-description">
            One simple platform to manage hostel life.
            Stay updated, manage your daily activities
            and keep everything organized.
          </p>

          <div class="feature-list">

            <div class="feature-item">
              <div class="feature-icon">✓</div>
              <span>Easy attendance management</span>
            </div>

            <div class="feature-item">
              <div class="feature-icon">✓</div>
              <span>Instant hostel announcements</span>
            </div>

            <div class="feature-item">
              <div class="feature-icon">✓</div>
              <span>Simple complaint tracking</span>
            </div>

          </div>

        </div>


        <div class="brand-footer">
          <span>HOSTEL MANAGEMENT, SIMPLIFIED.</span>
          <span>© ${new Date().getFullYear()} HostelConnect</span>
        </div>

      </section>



      <section class="login-panel">

        <div class="login-content">

          <div class="login-heading">

            <span class="login-eyebrow">
              WELCOME BACK
            </span>

            <h2>Sign in to your account</h2>

            <p>
              Enter your details to access HostelConnect.
            </p>

          </div>


          <form id="loginForm">

            <div class="form-group">

              <label for="email">
                Email Address
              </label>

              <div class="input-wrapper">

                <span class="input-icon">✉</span>

                <input
                  type="email"
                  id="email"
                  placeholder="Enter your email address"
                  autocomplete="username"
                  required
                >

              </div>

            </div>


            <div class="form-group">

              <div class="password-label">

                <label for="password">
                  Password
                </label>

                <button
                  type="button"
                  id="forgotPassword"
                  class="text-button"
                >
                  Forgot password?
                </button>

              </div>


              <div class="input-wrapper">

                <span class="input-icon">▣</span>

                <input
                  type="password"
                  id="password"
                  placeholder="Enter your password"
                  autocomplete="current-password"
                  required
                >

                <button
                  type="button"
                  id="togglePassword"
                  class="password-toggle"
                >
                  Show
                </button>

              </div>

            </div>



            <div class="form-options">

              <label class="remember-option">
                <input type="checkbox" id="rememberMe">
                <span>Remember me</span>
              </label>

            </div>



            <button
              type="submit"
              class="login-button"
            >
              <span>Sign In</span>
              <span class="button-arrow">→</span>
            </button>


            <div
              id="loginMessage"
              class="login-message"
              aria-live="polite"
            ></div>

          </form>



          <!-- DEVELOPMENT PREVIEW -->

          <div class="preview-options">

            <p class="preview-heading">
              DEVELOPMENT PREVIEW
            </p>

            <button
              type="button"
              id="previewStudent"
              class="preview-button"
            >
              Preview Student App
            </button>

            <button
              type="button"
              id="previewWarden"
              class="preview-button"
            >
              Preview Warden Dashboard
            </button>

            <button
              type="button"
              id="previewAdmin"
              class="preview-button"
            >
              Preview Super Admin Dashboard
            </button>

          </div>


          <div class="security-note">
            <span>🔒</span>
            <p>Your account access is protected.</p>
          </div>

          <div class="login-footer">
            <p>
              Your account role is assigned by the hostel administrator.
            </p>
          </div>

        </div>

      </section>

    </main>

  `


  // PASSWORD SHOW / HIDE

  document
    .querySelector('#togglePassword')
    .addEventListener('click', () => {

      const password = document.querySelector('#password')
      const button = document.querySelector('#togglePassword')

      const show = password.type === 'password'

      password.type = show ? 'text' : 'password'

      button.textContent = show ? 'Hide' : 'Show'

    })


  // REAL SUPABASE LOGIN

  document
    .querySelector('#loginForm')
    .addEventListener('submit', async event => {

      event.preventDefault()

      const email = document.querySelector('#email').value.trim()
      const password = document.querySelector('#password').value
      const submitButton = document.querySelector('.login-button')

      if (!email || !password) {
        showLoginMessage('Enter your email address and password.')
        return
      }

      submitButton.disabled = true
      submitButton.querySelector('span:first-child').textContent = 'Signing In...'

      try {

        const { user, profile } = await loginUser(email, password)

        activeAuthUser = user
        activeAuthProfile = profile
        authenticatedStudent = null

        attendanceMarked = false
        attendanceLocationMessage = ''

        if (isPasswordSetupFlow(user)) {
          renderPasswordSetupScreen()
          return
        }

        await routeAuthenticatedUser(user, profile)

      } catch (error) {

        console.error('Login failed:', error)

        const message = error?.message === 'Invalid login credentials'
          ? 'Incorrect email or password. Please try again.'
          : error?.message || 'Unable to sign in. Please try again.'

        showLoginMessage(message)

      } finally {

        const currentButton = document.querySelector('.login-button')

        if (currentButton) {
          currentButton.disabled = false
          currentButton.querySelector('span:first-child').textContent = 'Sign In'
        }
      }

    })


  // FORGOT PASSWORD

  document
    .querySelector('#forgotPassword')
    .addEventListener('click', async () => {
      const email = document.querySelector('#email').value.trim().toLowerCase()
      const button = document.querySelector('#forgotPassword')

      if (!email) {
        showLoginMessage('Enter your registered email address first.')
        document.querySelector('#email').focus()
        return
      }

      button.disabled = true
      button.textContent = 'Sending...'

      try {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/`
        })

        if (error) throw error

        showLoginMessage(
          'Password reset email sent. Check your inbox and spam folder.'
        )
      } catch (error) {
        console.error('Password reset request failed:', error)
        showLoginMessage(
          error.message || 'Unable to send password reset email.'
        )
      } finally {
        const currentButton = document.querySelector('#forgotPassword')
        if (currentButton) {
          currentButton.disabled = false
          currentButton.textContent = 'Forgot password?'
        }
      }
    })


  // STUDENT PREVIEW

  document
    .querySelector('#previewStudent')
    .addEventListener('click', () => {

      const availableStudents = demoStudents
        .map(student =>
          `${student.id} - ${student.name} (${student.email})`
        )
        .join('\n')

      const currentStudent = getDemoStudent()

      const selectedId = window.prompt(
        `Select a demo student by Student ID:\n\n${availableStudents}\n\nEnter Student ID:`,
        currentStudent?.id || 'ST001'
      )

      if (selectedId === null) return

      const success = setDemoStudent(
        selectedId.trim().toUpperCase()
      )

      if (!success) {
        window.alert(
          'Student ID not found. Please enter an ID from the list.'
        )
        return
      }

      activeAuthUser = null
      activeAuthProfile = null
      authenticatedStudent = null

      attendanceMarked = false
      attendanceLocationMessage = ''

      renderStudentDashboard()

    })


  // WARDEN PREVIEW

  document
    .querySelector('#previewWarden')
    .addEventListener('click', () => {

      renderWardenDashboard(app, {
        notices,
        complaints,
        onLogout: renderLogin
      })

    })


  // SUPER ADMIN PREVIEW

  document
    .querySelector('#previewAdmin')
    .addEventListener('click', () => {

      renderAdminDashboard(app, {
        onLogout: renderLogin
      })

    })

}


// ========================================
// LOGIN MESSAGE
// ========================================

function showLoginMessage(message) {

  const box = document.querySelector('#loginMessage')

  if (!box) return

  box.textContent = message

  box.className = 'login-message visible'

}


// ========================================
// STUDENT INVITATION / PASSWORD SETUP SCREEN
// ========================================

function renderPasswordSetupScreen() {
  app.innerHTML = `
    <main class="auth-layout">

      <section class="brand-panel">
        <div class="brand-logo">
          <div class="logo-icon">H</div>
          <span>HostelConnect</span>
        </div>

        <div class="brand-content">
          <div class="welcome-tag">
            <span class="live-dot"></span>
            SECURE ACCOUNT SETUP
          </div>

          <h1>
            Welcome to<br>
            <span>HostelConnect.</span>
          </h1>

          <p class="brand-description">
            Your account invitation has been verified.
            Create a password to securely access your hostel account.
          </p>
        </div>

        <div class="brand-footer">
          <span>HOSTEL MANAGEMENT, SIMPLIFIED.</span>
          <span>© ${new Date().getFullYear()} HostelConnect</span>
        </div>
      </section>

      <section class="login-panel">
        <div class="login-content">

          <div class="login-heading">
            <span class="login-eyebrow">FIRST-TIME ACCESS</span>
            <h2>Create your password</h2>
            <p>Choose a strong password for your HostelConnect account.</p>
          </div>

          <form id="passwordSetupForm">

            <div class="form-group">
              <label for="newStudentPassword">New Password</label>

              <div class="input-wrapper">
                <span class="input-icon">▣</span>
                <input
                  type="password"
                  id="newStudentPassword"
                  placeholder="At least 8 characters"
                  minlength="8"
                  autocomplete="new-password"
                  required
                >
                <button
                  type="button"
                  id="toggleNewStudentPassword"
                  class="password-toggle"
                >Show</button>
              </div>
            </div>

            <div class="form-group">
              <label for="confirmStudentPassword">Confirm Password</label>

              <div class="input-wrapper">
                <span class="input-icon">▣</span>
                <input
                  type="password"
                  id="confirmStudentPassword"
                  placeholder="Enter password again"
                  minlength="8"
                  autocomplete="new-password"
                  required
                >
                <button
                  type="button"
                  id="toggleConfirmStudentPassword"
                  class="password-toggle"
                >Show</button>
              </div>
            </div>

            <button type="submit" class="login-button" id="saveStudentPassword">
              <span>Set Password</span>
              <span class="button-arrow">→</span>
            </button>

            <div
              id="passwordSetupMessage"
              class="login-message"
              role="status"
              aria-live="polite"
            ></div>

          </form>

          <p class="demo-note">
            Use at least 8 characters. Do not share your password with anyone.
          </p>

        </div>
      </section>

    </main>
  `

  const newPasswordInput = document.querySelector('#newStudentPassword')
  const confirmPasswordInput = document.querySelector('#confirmStudentPassword')

  document
    .querySelector('#toggleNewStudentPassword')
    .addEventListener('click', () => {
      const button = document.querySelector('#toggleNewStudentPassword')
      const show = newPasswordInput.type === 'password'
      newPasswordInput.type = show ? 'text' : 'password'
      button.textContent = show ? 'Hide' : 'Show'
    })

  document
    .querySelector('#toggleConfirmStudentPassword')
    .addEventListener('click', () => {
      const button = document.querySelector('#toggleConfirmStudentPassword')
      const show = confirmPasswordInput.type === 'password'
      confirmPasswordInput.type = show ? 'text' : 'password'
      button.textContent = show ? 'Hide' : 'Show'
    })

  document
    .querySelector('#passwordSetupForm')
    .addEventListener('submit', async event => {
      event.preventDefault()

      const password = newPasswordInput.value
      const confirmPassword = confirmPasswordInput.value
      const submitButton = document.querySelector('#saveStudentPassword')
      const messageBox = document.querySelector('#passwordSetupMessage')

      const showSetupMessage = message => {
        messageBox.textContent = message
        messageBox.className = 'login-message visible'
      }

      if (password.length < 8) {
        showSetupMessage('Password must contain at least 8 characters.')
        return
      }

      if (password !== confirmPassword) {
        showSetupMessage('Passwords do not match. Please try again.')
        return
      }

      submitButton.disabled = true
      submitButton.querySelector('span:first-child').textContent = 'Saving...'

      try {
        const currentUser = activeAuthUser ||
          (await supabase.auth.getUser()).data.user

        if (!currentUser) {
          throw new Error(
            'Your invitation session is missing or expired. Open the latest invitation email again.'
          )
        }

        const updatedMetadata = {
          ...(currentUser.user_metadata || {}),
          password_initialized: true
        }

        const { data: updateData, error: updateError } =
          await supabase.auth.updateUser({
            password,
            data: updatedMetadata
          })

        if (updateError) throw updateError

        const updatedUser = updateData.user || currentUser

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name, role')
          .eq('id', updatedUser.id)
          .single()

        if (profileError) {
          throw new Error(
            'Password was saved, but your account profile could not be loaded. Please sign in again or contact the Warden.'
          )
        }

        activeAuthUser = updatedUser
        activeAuthProfile = profile
        authenticatedStudent = null
        attendanceMarked = false
        attendanceLocationMessage = ''

        // Remove invite/recovery tokens from the visible address bar.
        window.history.replaceState(
          {},
          document.title,
          window.location.pathname
        )

        await routeAuthenticatedUser(updatedUser, profile)

      } catch (error) {
        console.error('Student password setup failed:', error)
        showSetupMessage(
          error.message || 'Unable to set your password. Please try again.'
        )

        submitButton.disabled = false
        submitButton.querySelector('span:first-child').textContent = 'Set Password'
      }
    })
}


// ========================================
// AUTHENTICATED ROLE ROUTING
// ========================================

async function routeAuthenticatedUser(user, profile) {

  if (!user || !profile) {
    throw new Error('Authenticated account profile could not be loaded.')
  }


  // ========================================
  // STUDENT LOGIN
  // ========================================

  if (profile.role === 'student') {

    const { data: studentRecord, error } = await supabase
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
        hostels(name)
      `)
      .eq('auth_user_id', user.id)
      .maybeSingle()


    if (error) {
      console.error('Student record lookup failed:', error)

      renderAuthenticatedLanding(
        profile,
        'Your account is authenticated, but the student record could not be loaded. Please contact the administrator.'
      )

      return
    }


    if (!studentRecord) {

      renderAuthenticatedLanding(
        profile,
        'Your login account exists, but it is not linked to a Student Record yet. Ask the Warden or Super Admin to link your account.'
      )

      return
    }


    authenticatedStudent = {

      id: studentRecord.student_code,

      databaseId: studentRecord.id,

      name: studentRecord.full_name,

      email: studentRecord.email || '',

      mobile: studentRecord.mobile || '',

      course: studentRecord.course || '',

      year: studentRecord.academic_year || '',

      hostel: studentRecord.hostels?.name || 'Not Assigned',

      hostelId: studentRecord.hostel_id,

      room: studentRecord.room_number ?? null,

      wardenName: '',

      assignmentHistory: []

    }

    renderStudentDashboard()
    return
  }


  // ========================================
  // WARDEN LOGIN
  // ========================================

  if (profile.role === 'warden') {

    const { data: hostel, error } = await supabase
      .from('hostels')
      .select('id, name, address, photo_url')
      .eq('warden_user_id', user.id)
      .maybeSingle()


    if (error) {

      console.error('Warden hostel lookup failed:', error)

      renderAuthenticatedLanding(
        profile,
        'Your Warden account is authenticated, but the assigned hostel could not be loaded.'
      )

      return
    }


    if (!hostel) {

      renderAuthenticatedLanding(
        profile,
        'Your Warden account is authenticated, but no hostel is assigned yet. Contact the Super Admin.'
      )

      return
    }


    // OPEN LIVE WARDEN DASHBOARD

    renderWardenDashboard(app, {
      notices,
      complaints,
      onLogout: handleAuthenticatedLogout,
      wardenProfile: profile,
      hostel
    })

    return
  }


  // ========================================
  // SUPER ADMIN LOGIN
  // ========================================

  if (profile.role === 'super_admin') {

    renderAdminDashboard(app, {
      onLogout: handleAuthenticatedLogout,
      adminProfile: profile
    })

    return
  }


  // ========================================
  // UNSUPPORTED ROLE
  // ========================================

  await logoutUser()

  activeAuthUser = null
  activeAuthProfile = null
  authenticatedStudent = null

  renderLogin()

  showLoginMessage(
    'This account has an unsupported role. Contact the administrator.'
  )
}


// ========================================
// AUTHENTICATED LANDING PAGE
// ========================================

function renderAuthenticatedLanding(profile, message, hostelName = '') {

  const roleNames = {
    super_admin: 'Super Admin',
    warden: 'Warden',
    student: 'Student'
  }

  app.innerHTML = `

    <main class="student-app">

      <section class="student-card profile-card">

        <div class="profile-avatar">
          ${escapeHTML((profile.full_name || 'U').charAt(0).toUpperCase())}
        </div>

        <span class="section-eyebrow">
          HOSTELCONNECT ACCOUNT
        </span>

        <h2>Login Successful</h2>

        <p class="muted-text">
          ${escapeHTML(profile.full_name || 'User')}
        </p>


        <div class="info-row">
          <span>Account Role</span>
          <strong>
            ${escapeHTML(roleNames[profile.role] || profile.role)}
          </strong>
        </div>


        ${hostelName ? `

          <div class="info-row">
            <span>Assigned Hostel</span>
            <strong>${escapeHTML(hostelName)}</strong>
          </div>

        ` : ''}


        <p class="demo-note">
          ${escapeHTML(message)}
        </p>


        <button
          id="authenticatedLogout"
          class="primary-action"
          type="button"
        >
          Logout
        </button>

      </section>

    </main>

  `


  document
    .querySelector('#authenticatedLogout')
    .addEventListener('click', handleAuthenticatedLogout)

}


// ========================================
// AUTHENTICATED LOGOUT
// ========================================

async function handleAuthenticatedLogout() {

  try {

    await logoutUser()

  } catch (error) {

    console.error('Logout failed:', error)

    window.alert(
      'Logout could not be completed. Please try again.'
    )

    return
  }


  activeAuthUser = null
  activeAuthProfile = null
  authenticatedStudent = null

  attendanceMarked = false
  attendanceLocationMessage = ''

  renderLogin()
}


// ========================================
// RESTORE LOGIN SESSION AFTER REFRESH
// ========================================

async function restoreAuthenticatedSession() {

  try {

    const { data, error } = await supabase.auth.getSession()

    if (error) throw error

    if (!data.session?.user) {
      if (['invite', 'recovery'].includes(initialAuthFlowType)) {
        showLoginMessage(
          'This invitation or password reset link is invalid or expired. Ask the Warden to send a new invitation or request another reset email.'
        )
      }
      return
    }


    const user = data.session.user

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name, role')
      .eq('id', user.id)
      .single()


    if (profileError) throw profileError


    activeAuthUser = user
    activeAuthProfile = profile

    if (isPasswordSetupFlow(user)) {
      renderPasswordSetupScreen()
      return
    }

    await routeAuthenticatedUser(user, profile)

  } catch (error) {

    console.error('Session restore failed:', error)

  }
}


// ========================================
// STUDENT PROFILE HELPERS
// ========================================

function getStudentContent(page) {

  const student = getCurrentStudent()

  if (!student) {
    return `
      <section class="student-card">
        <h2>Student profile unavailable</h2>
        <p class="muted-text">No demo student record is configured.</p>
      </section>
    `
  }


  // ========================================
  // ATTENDANCE
  // ========================================

  if (page === 'attendance') {

    const timeOpen = isAttendanceTimeOpen()

    return `

      <div class="page-heading">

        <div>
          <span class="section-eyebrow">DAILY RECORD</span>
          <h1>My Attendance</h1>
          <p>
            View and manage your daily hostel attendance.
          </p>
        </div>

      </div>


      <section class="student-card attendance-detail-card">

        <div class="card-icon attendance-icon">✓</div>

        <h2>Today's Attendance</h2>

        <p class="muted-text">
          ${attendanceMarked
            ? 'Attendance marked in this local demo.'
            : 'Your attendance has not been marked yet.'}
        </p>


        <div class="attendance-time-info">
          <strong>Attendance Timing</strong>
          <span>7:00 PM – 10:00 PM</span>
        </div>


        <div class="attendance-location-info">
          <strong>Assigned Hostel</strong>
          <span>
            ${escapeHTML(student.hostel || 'Not Assigned')}
            · 150m Demo Radius
          </span>
        </div>


        <button
          id="markAttendance"
          class="primary-action"
          ${attendanceMarked || !timeOpen ? 'disabled' : ''}
        >
          ${attendanceMarked
            ? 'Attendance Marked ✓'
            : timeOpen
              ? 'Mark My Attendance'
              : 'Attendance Currently Closed'}
        </button>


        <p class="demo-note">
          ${timeOpen
            ? 'Location is requested only after you click Mark My Attendance. Final attendance saving is not connected yet.'
            : 'Attendance is scheduled from 7:00 PM to 10:00 PM IST.'}
        </p>


        <p
          id="attendanceLocationMessage"
          class="demo-note"
          role="status"
          aria-live="polite"
        >${escapeHTML(attendanceLocationMessage)}</p>

      </section>



      <section class="student-card">

        <h2>Attendance Information</h2>

        <div class="info-row">
          <span>Attendance Timing</span>
          <strong>7 PM – 10 PM</strong>
        </div>

        <div class="info-row">
          <span>Attendance Location</span>
          <strong>${escapeHTML(student.hostel || 'Not Assigned')}</strong>
        </div>

        <div class="info-row">
          <span>Assigned Room</span>
          <strong>
            ${student.room === null ? 'Not Assigned' : `Room ${student.room}`}
          </strong>
        </div>

        <div class="info-row">
          <span>Attendance Radius</span>
          <strong>150 Metres (Demo)</strong>
        </div>

        <div class="info-row">
          <span>Attendance Limit</span>
          <strong>Once Per Day</strong>
        </div>

        <div class="info-row">
          <span>Attendance History</span>
          <strong>Not Connected</strong>
        </div>

      </section>

    `
  }


  // ========================================
  // NOTICES
  // ========================================

  if (page === 'notices') {

    const sortedNotices = [...notices].sort(
      (a, b) => Number(b.isImportant) - Number(a.isImportant)
    )

    return `

      <div class="page-heading">

        <div>
          <span class="section-eyebrow">HOSTEL UPDATES</span>
          <h1>Notice Board</h1>
          <p>
            Announcements published by your hostel warden.
          </p>
        </div>

      </div>


      ${sortedNotices.map(notice => `

        <article class="student-card notice-card">

          <div class="notice-topline">

            <span class="notice-category ${
              notice.isImportant ? 'important-category' : ''
            }">

              ${notice.isImportant
                ? '⚠ IMPORTANT'
                : escapeHTML(notice.type || 'General')}

            </span>

            <span class="muted-text">
              ${escapeHTML(notice.date || '')}
              ·
              ${escapeHTML(notice.time || '')}
            </span>

          </div>

          <h2>${escapeHTML(notice.title)}</h2>
          <p>${escapeHTML(notice.description)}</p>

        </article>

      `).join('')}


      ${notices.length === 0
        ? '<p class="empty-state">No notices are available.</p>'
        : ''}


      <p class="demo-note">
        Warden and Student previews share demo notices in this browser session.
      </p>

    `
  }


  // ========================================
  // COMPLAINTS
  // ========================================

  if (page === 'complaints') {

    const activeComplaints = complaints.filter(
      item => !item.archived && item.status !== 'withdrawn'
    )

    const historyComplaints = complaints.filter(
      item => item.archived || item.status === 'withdrawn'
    )

    return `

      <div class="page-heading">

        <div>
          <span class="section-eyebrow">STUDENT SUPPORT</span>
          <h1>My Complaints</h1>
          <p>
            Submit an issue and track its progress.
          </p>
        </div>

      </div>



      <section class="student-card">

        <h2>Submit a Complaint</h2>

        <form id="complaintForm" class="complaint-form">

          <div class="form-group">

            <label for="complaintTitle">
              Complaint Title
            </label>

            <input
              id="complaintTitle"
              type="text"
              placeholder="Enter complaint title"
              maxlength="100"
              required
            >

          </div>


          <div class="form-group">

            <label for="complaintCategory">
              Category
            </label>

            <select id="complaintCategory" required>
              <option value="">Select category</option>
              <option>Maintenance</option>
              <option>Electrical</option>
              <option>Water Supply</option>
              <option>Room Related</option>
              <option>Cleanliness</option>
              <option>Other</option>
            </select>

          </div>


          <div class="form-group">

            <label for="complaintDescription">
              Description
            </label>

            <textarea
              id="complaintDescription"
              rows="4"
              placeholder="Explain your issue..."
              maxlength="1000"
              required
            ></textarea>

          </div>


          <button type="submit" class="primary-action">
            Submit Complaint
          </button>

        </form>

        <p class="demo-note">
          Demo only. Database integration is pending.
        </p>

      </section>



      <section class="student-card">

        <div class="card-heading">
          <div>
            <span class="section-eyebrow">TRACK YOUR ISSUES</span>
            <h2>Active Complaints (${activeComplaints.length})</h2>
          </div>
        </div>


        ${activeComplaints.length === 0

          ? '<p class="empty-state">No active complaints.</p>'

          : activeComplaints.map(item => `

            <article class="complaint-management-item">

              <div class="complaint-item-header">

                <div>
                  <strong>${escapeHTML(item.title)}</strong>
                  <p>
                    ${escapeHTML(item.category)}
                    ·
                    ${escapeHTML(item.date)}
                  </p>
                </div>

                <span class="complaint-status status-${escapeHTML(item.status)}">
                  ${escapeHTML(
                    item.status === 'inProgress'
                      ? 'In Progress'
                      : item.status
                  )}
                </span>

              </div>


              <p class="complaint-description">
                ${escapeHTML(item.description)}
              </p>


              <div class="complaint-actions">

                ${item.status === 'pending' ? `

                  <button
                    class="danger-outline-button"
                    data-complaint-action="withdraw"
                    data-id="${escapeHTML(item.id)}"
                  >
                    Withdraw Complaint
                  </button>

                ` : ''}


                ${item.status === 'inProgress' && !item.closeRequested ? `

                  <button
                    class="secondary-outline-button"
                    data-complaint-action="requestClosure"
                    data-id="${escapeHTML(item.id)}"
                  >
                    Request Closure
                  </button>

                ` : ''}


                ${item.closeRequested ? `

                  <span class="muted-text">
                    Closure request sent to Warden.
                  </span>

                ` : ''}


                ${item.status === 'resolved' ? `

                  <button
                    class="primary-action"
                    data-complaint-action="archive"
                    data-id="${escapeHTML(item.id)}"
                  >
                    Archive Complaint
                  </button>

                ` : ''}

              </div>

            </article>

          `).join('')

        }

      </section>



      <section class="student-card">

        <div class="card-heading">
          <div>
            <span class="section-eyebrow">COMPLAINT HISTORY</span>
            <h2>History (${historyComplaints.length})</h2>
          </div>
        </div>


        ${historyComplaints.length === 0

          ? '<p class="empty-state">No previous complaints.</p>'

          : historyComplaints.map(item => `

            <div class="complaint-item">

              <div>
                <strong>${escapeHTML(item.title)}</strong>
                <p>
                  ${escapeHTML(item.category)}
                  ·
                  ${escapeHTML(item.date)}
                </p>
              </div>

              <span class="complaint-status ${
                item.status === 'withdrawn'
                  ? 'status-withdrawn'
                  : 'status-resolved'
              }">
                ${item.status === 'withdrawn'
                  ? 'Withdrawn'
                  : 'Archived'}
              </span>

            </div>

          `).join('')

        }

      </section>


      <p class="demo-note">
        Complaints are archived, not permanently deleted.
      </p>

    `
  }


  // ========================================
  // STUDENT PROFILE
  // ========================================

  if (page === 'profile') {

    return `

      <div class="page-heading">

        <div>
          <span class="section-eyebrow">MY ACCOUNT</span>
          <h1>My Profile</h1>
          <p>
            Your personal, academic and hostel information.
          </p>
        </div>

      </div>



      <section class="student-card profile-card">

        <div class="profile-avatar">
          ${escapeHTML(student.name.charAt(0).toUpperCase())}
        </div>

        <h2>${escapeHTML(student.name)}</h2>

        <p class="muted-text">
          ${escapeHTML(student.course || 'Not Provided')}
        </p>

        <span class="warden-room-tag">
          ${escapeHTML(student.id)}
        </span>

        <p class="demo-note">
          ${activeAuthUser ? 'AUTHENTICATED STUDENT PROFILE' : 'DEMO STUDENT PROFILE'}
        </p>

      </section>



      <section class="student-card">

        <div class="card-heading">
          <div>
            <span class="section-eyebrow">PERSONAL DETAILS</span>
            <h2>My Information</h2>
          </div>
        </div>


        <div class="info-row">
          <span>Full Name</span>
          <strong>${escapeHTML(student.name)}</strong>
        </div>

        <div class="info-row">
          <span>Student ID</span>
          <strong>${escapeHTML(student.id)}</strong>
        </div>

        <div class="info-row">
          <span>Email Address</span>
          <strong>${escapeHTML(student.email || 'Not Provided')}</strong>
        </div>

        <div class="info-row">
          <span>Mobile Number</span>
          <strong>${escapeHTML(student.mobile || 'Not Provided')}</strong>
        </div>

        <div class="info-row">
          <span>Degree / Course</span>
          <strong>${escapeHTML(student.course || 'Not Provided')}</strong>
        </div>

        <div class="info-row">
          <span>Academic Year</span>
          <strong>${escapeHTML(student.year || 'Not Provided')}</strong>
        </div>

      </section>



      <section class="student-card">

        <div class="card-heading">
          <div>
            <span class="section-eyebrow">ACCOMMODATION</span>
            <h2>My Hostel Details</h2>
          </div>

          <span class="round-card-icon">⌂</span>
        </div>


        <div class="info-row">
          <span>Assigned Hostel</span>
          <strong>${escapeHTML(student.hostel || 'Not Assigned')}</strong>
        </div>

        <div class="info-row">
          <span>Room Number</span>
          <strong>
            ${student.room === null
              ? 'Not Assigned'
              : `Room ${student.room}`}
          </strong>
        </div>

        <div class="info-row">
          <span>Hostel Warden</span>
          <strong>${escapeHTML(student.wardenName || 'Not Assigned')}</strong>
        </div>

        <div class="info-row">
          <span>Attendance Timing</span>
          <strong>7:00 PM – 10:00 PM</strong>
        </div>


        <p class="demo-note">
          Hostel and room assignments are managed by the Warden or Super Admin.
          Students cannot change their own assignment.
        </p>

      </section>


      <p class="demo-note">
        ${activeAuthUser
          ? 'Your personal and room information is loaded from the HostelConnect database.'
          : 'This is shared demo data. Actual student information will be loaded from the secure database after backend authentication is connected.'}
      </p>

    `
  }


  // ========================================
  // STUDENT OVERVIEW
  // ========================================

  return `

    <div class="page-heading overview-heading">

      <div>
        <span class="section-eyebrow">
          STUDENT OVERVIEW
        </span>

        <h1>Welcome to HostelConnect</h1>

        <p>
          Here is your hostel activity at a glance.
        </p>
      </div>

      <div class="today-date">
        ${getCurrentDate()}
      </div>

    </div>



    <div class="demo-banner">
      <span>ⓘ</span>
      ${activeAuthUser
        ? 'You are signed in. Student profile and room information are loaded from the database.'
        : 'You are viewing a demo. Real student data will appear after backend integration.'}
    </div>



    ${renderImportantNotices()}



    <section class="stats-grid">

      <article class="stat-card">

        <div class="stat-top">
          <span class="stat-icon blue">✓</span>
          <span class="stat-caption">ATTENDANCE</span>
        </div>

        <h2>
          ${attendanceMarked ? 'Marked' : 'Not marked'}
        </h2>

        <p>Today's attendance</p>

      </article>



      <article class="stat-card">

        <div class="stat-top">
          <span class="stat-icon purple">⌂</span>
          <span class="stat-caption">MY ROOM</span>
        </div>

        <h2>
          ${student.room === null
            ? 'Not assigned'
            : `Room ${student.room}`}
        </h2>

        <p>${escapeHTML(student.hostel || 'Hostel not assigned')}</p>

      </article>



      <article class="stat-card">

        <div class="stat-top">
          <span class="stat-icon orange">▤</span>
          <span class="stat-caption">NOTICES</span>
        </div>

        <h2>${notices.length}</h2>

        <p>Available notices</p>

      </article>



      <article class="stat-card">

        <div class="stat-top">
          <span class="stat-icon green">✉</span>
          <span class="stat-caption">COMPLAINTS</span>
        </div>

        <h2>
          ${complaints.filter(
            item => !item.archived &&
                    item.status !== 'withdrawn'
          ).length}
        </h2>

        <p>Active complaints</p>

      </article>

    </section>



    <section class="student-content-grid">


      <article class="student-card attendance-home-card">

        <div class="card-heading">

          <div>
            <span class="section-eyebrow">DAILY CHECK-IN</span>
            <h2>Today's Attendance</h2>
          </div>

          <span class="round-card-icon">✓</span>

        </div>


        <p class="muted-text">
          ${attendanceMarked
            ? 'Attendance marked in this local demo.'
            : 'Your attendance has not been marked yet.'}
        </p>


        <button
          id="markAttendance"
          class="primary-action"
          ${attendanceMarked || !isAttendanceTimeOpen() ? 'disabled' : ''}
        >
          ${attendanceMarked
            ? 'Attendance Marked ✓'
            : isAttendanceTimeOpen()
              ? 'Mark My Attendance'
              : 'Attendance Currently Closed'}
        </button>


        <p class="demo-note">
          Daily timing: 7 PM – 10 PM IST.
          Location is requested only when you tap the button.
        </p>


        <p
          id="attendanceLocationMessage"
          class="demo-note"
          role="status"
          aria-live="polite"
        >${escapeHTML(attendanceLocationMessage)}</p>

      </article>



      <article class="student-card room-home-card">

        <div class="card-heading">

          <div>
            <span class="section-eyebrow">ACCOMMODATION</span>
            <h2>My Room</h2>
          </div>

          <span class="round-card-icon">⌂</span>

        </div>


        <div class="room-placeholder">

          <span class="room-number">
            ${student.room === null ? '— —' : student.room}
          </span>

          <span>
            ${student.room === null
              ? 'Room not assigned'
              : 'Assigned Room'}
          </span>

        </div>


        <div class="info-row">
          <span>Hostel</span>
          <strong>${escapeHTML(student.hostel || 'Not Assigned')}</strong>
        </div>


        <div class="info-row">
          <span>Warden</span>
          <strong>${escapeHTML(student.wardenName || 'Not Assigned')}</strong>
        </div>


        <p class="muted-text">
          Your room assignment is managed by the hostel Warden.
        </p>


        <button
          type="button"
          class="view-all-button"
          data-page="profile"
        >
          View My Hostel Details →
        </button>

      </article>

    </section>



    <section class="student-card home-notices">

      <div class="card-heading">

        <div>
          <span class="section-eyebrow">LATEST UPDATES</span>
          <h2>Recent Notices</h2>
        </div>

        <button class="view-all-button" data-page="notices">
          View all →
        </button>

      </div>


      ${notices.slice(0, 5).map(notice => `

        <div class="home-notice-item">

          <div class="notice-bullet"></div>

          <div>

            <strong>
              ${escapeHTML(notice.title)}
            </strong>

            <p>
              ${escapeHTML(notice.description)}
            </p>

            <span>
              ${escapeHTML(notice.date || '')}
              ·
              ${escapeHTML(notice.time || '')}
            </span>

          </div>

        </div>

      `).join('')}

    </section>

  `
}


// ========================================
// STUDENT DASHBOARD
// ========================================

function renderStudentDashboard(activePage = 'overview') {

  const student = getCurrentStudent()

  const pageTitles = {
    overview: 'Overview',
    attendance: 'My Attendance',
    notices: 'Notice Board',
    complaints: 'My Complaints',
    profile: 'My Profile'
  }


  if (!student) {
    app.innerHTML = `
      <main class="student-app">

        <section class="student-card">
          <h2>Student profile unavailable</h2>
          <p class="muted-text">
            No demo student record is configured.
          </p>

          <button id="demoLogout" class="logout-button">
            ← Back to Login
          </button>
        </section>

      </main>
    `

    document
      .querySelector('#demoLogout')
      ?.addEventListener('click', renderLogin)

    return
  }


  app.innerHTML = `

    <main class="student-app">

      <aside class="student-sidebar">

        <div class="student-brand">
          <div class="student-brand-icon">H</div>
          <span>HostelConnect</span>
        </div>


        <div class="sidebar-label">
          STUDENT MENU
        </div>


        <nav class="student-navigation">

          <button
            class="student-nav-item ${activePage === 'overview' ? 'active' : ''}"
            data-page="overview"
          >
            <span>⌂</span> Overview
          </button>


          <button
            class="student-nav-item ${activePage === 'attendance' ? 'active' : ''}"
            data-page="attendance"
          >
            <span>✓</span> Attendance
          </button>


          <button
            class="student-nav-item ${activePage === 'notices' ? 'active' : ''}"
            data-page="notices"
          >
            <span>▤</span> Notices
          </button>


          <button
            class="student-nav-item ${activePage === 'complaints' ? 'active' : ''}"
            data-page="complaints"
          >
            <span>✉</span> Complaints
          </button>


          <button
            class="student-nav-item ${activePage === 'profile' ? 'active' : ''}"
            data-page="profile"
          >
            <span>◉</span> My Profile
          </button>

        </nav>



        <div class="sidebar-bottom">

          <div class="sidebar-user">

            <div class="user-avatar">
              ${escapeHTML(student.name.charAt(0).toUpperCase())}
            </div>

            <div>
              <strong>${escapeHTML(student.name)}</strong>
              <span>${activeAuthUser ? 'Signed In' : 'Demo Account'} · ${escapeHTML(student.id)}</span>
            </div>

          </div>


          <button id="demoLogout" class="logout-button">
            ← Back to Login
          </button>

        </div>

      </aside>



      <section class="student-main">

        <header class="student-topbar">

          <div>
            <span class="topbar-small">
              HOSTELCONNECT / STUDENT
            </span>

            <strong>${pageTitles[activePage]}</strong>
          </div>


          <div class="topbar-right">

            <span class="demo-mode-label">
              ${activeAuthUser ? 'SIGNED IN' : 'DEMO PREVIEW'}
            </span>

            <div class="topbar-avatar">
              ${escapeHTML(student.name.charAt(0).toUpperCase())}
            </div>

          </div>

        </header>



        <div class="student-page-content">
          ${getStudentContent(activePage)}
        </div>



        <footer class="student-footer">
          HostelConnect · Student Portal
        </footer>

      </section>



      <nav class="mobile-student-nav">

        <button
          data-page="overview"
          class="${activePage === 'overview' ? 'active' : ''}"
        >
          <span>⌂</span>
          <small>Home</small>
        </button>


        <button
          data-page="attendance"
          class="${activePage === 'attendance' ? 'active' : ''}"
        >
          <span>✓</span>
          <small>Attendance</small>
        </button>


        <button
          data-page="notices"
          class="${activePage === 'notices' ? 'active' : ''}"
        >
          <span>▤</span>
          <small>Notices</small>
        </button>


        <button
          data-page="complaints"
          class="${activePage === 'complaints' ? 'active' : ''}"
        >
          <span>✉</span>
          <small>Complaints</small>
        </button>


        <button
          data-page="profile"
          class="${activePage === 'profile' ? 'active' : ''}"
        >
          <span>◉</span>
          <small>Profile</small>
        </button>

      </nav>

    </main>

  `


  // PAGE NAVIGATION

  document.querySelectorAll('[data-page]').forEach(button => {

    button.addEventListener('click', () => {

      renderStudentDashboard(button.dataset.page)

    })

  })


  // LOGOUT

  document
    .querySelector('#demoLogout')
    .addEventListener('click', () => {

      if (activeAuthUser) {
        handleAuthenticatedLogout()
      } else {
        renderLogin()
      }

    })


  // STUDENT GPS LOCATION CHECK

  const attendanceButton = document.querySelector('#markAttendance')

  if (attendanceButton) {

    attendanceButton.addEventListener('click', () => {

      requestAttendanceLocation(attendanceButton)

    })

  }


  // COMPLAINT SUBMISSION

  const complaintForm = document.querySelector('#complaintForm')

  if (complaintForm) {

    complaintForm.addEventListener('submit', event => {

      event.preventDefault()

      const title = document.querySelector('#complaintTitle').value.trim()
      const category = document.querySelector('#complaintCategory').value
      const description = document.querySelector('#complaintDescription').value.trim()

      if (!title || !category || !description) {
        return
      }

      complaints.unshift({

        id: createId(),

        title,

        category,

        description,

        date: getCurrentDate(),

        status: 'pending',

        closeRequested: false,

        archived: false

      })

      renderStudentDashboard('complaints')

    })

  }


  // COMPLAINT ACTIONS

  document
    .querySelectorAll('[data-complaint-action]')
    .forEach(button => {

      button.addEventListener('click', () => {

        const complaint = complaints.find(
          item => item.id === button.dataset.id
        )

        if (!complaint) return

        const action = button.dataset.complaintAction


        if (
          action === 'withdraw' &&
          complaint.status === 'pending'
        ) {

          const confirmed = window.confirm(
            'Are you sure you want to withdraw this complaint?'
          )

          if (!confirmed) return

          complaint.status = 'withdrawn'

        }


        if (
          action === 'requestClosure' &&
          complaint.status === 'inProgress'
        ) {

          complaint.closeRequested = true

        }


        if (
          action === 'archive' &&
          complaint.status === 'resolved'
        ) {

          complaint.archived = true

        }

        renderStudentDashboard('complaints')

      })

    })

}


// ========================================
// START APPLICATION
// ========================================

renderLogin()
restoreAuthenticatedSession()