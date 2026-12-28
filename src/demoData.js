
export const students = [
  {
    id: 'ST001',
    name: 'Aarav Patil',
    email: 'aarav@example.com',
    mobile: '9876543210',
    course: 'BE Computer Engineering',
    year: 'Third Year',
    hostel: 'Boys Hostel No. 01',
    room: 0,
    wardenName: 'Warden Demo',
    assignmentHistory: []
  },
  {
    id: 'ST002',
    name: 'Rohan Deshmukh',
    email: 'rohan@example.com',
    mobile: '9876543211',
    course: 'Diploma in Mechanical',
    year: 'Second Year',
    hostel: 'Boys Hostel No. 01',
    room: 1,
    wardenName: 'Warden Demo',
    assignmentHistory: []
  },
  {
    id: 'ST003',
    name: 'Aditya Pawar',
    email: 'aditya@example.com',
    mobile: '9876543212',
    course: 'BCA',
    year: 'Third Year',
    hostel: 'Boys Hostel No. 01',
    room: 0,
    wardenName: 'Warden Demo',
    assignmentHistory: []
  },
  {
    id: 'ST004',
    name: 'Om Kulkarni',
    email: 'om@example.com',
    mobile: '9876543213',
    course: 'MBA',
    year: 'First Year',
    hostel: 'Boys Hostel No. 01',
    room: 3,
    wardenName: 'Warden Demo',
    assignmentHistory: []
  }
]

export const DEMO_STUDENT_ID = 'ST001'

let activeDemoStudentId = DEMO_STUDENT_ID

export function getDemoStudent() {
  return students.find(
    student => student.id === activeDemoStudentId
  ) || null
}

export function setDemoStudent(studentId) {
  const exists = students.some(
    student => student.id === studentId
  )

  if (!exists) return false

  activeDemoStudentId = studentId
  return true
}
