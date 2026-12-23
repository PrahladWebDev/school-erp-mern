'use strict';

// Everything the demo seeder writes that is plain text. All people are invented.
const PASSWORDS = {
  super_admin: 'Super@1234', school_admin: 'Admin@1234', teacher: 'Teacher@1234', student: 'Student@1234', parent: 'Parent@1234',
  accountant: 'Account@1234', librarian: 'Library@1234', receptionist: 'Reception@1234', transport_manager: 'Transport@1234'
};

const SUB = { hi: 'Hindi', en: 'English', ma: 'Mathematics', ev: 'Environmental Studies', sc: 'Science', so: 'Social Studies', co: 'Computer', sa: 'Sanskrit', ph: 'Physics', ch: 'Chemistry', bi: 'Biology' };
const PRIMARY = [SUB.hi, SUB.en, SUB.ma, SUB.ev];
const MIDDLE = [SUB.hi, SUB.en, SUB.ma, SUB.sc, SUB.so, SUB.co];
const HIGH = [SUB.hi, SUB.en, SUB.ma, SUB.sc, SUB.so, SUB.sa];
const SENIOR = [SUB.en, SUB.ph, SUB.ch, SUB.ma, SUB.bi, SUB.co];
const range = (a, b, subjects, sections) => Array.from({ length: b - a + 1 }, (_, i) => ({ n: a + i, subjects, sections }));

const SCHOOLS = [
  {
    code: 'DEMO2024', name: 'Gram Vidyalaya Demo School', shortName: 'GVD', type: 'primary', board: 'State Board', medium: 'Hindi',
    plan: 'standard', monthsLeft: 14, color: '#1a56db', principal: 'Dr Meera Joshi', phone: '9000010000', hindiNames: true,
    address: { line1: 'Near Panchayat Bhawan', village: 'Bhartaul', taluka: 'Bareilly', district: 'Bareilly', state: 'Uttar Pradesh', pincode: '243122' },
    location: { lat: 28.40, lng: 79.42 }, tuition: 2800, classes: [...range(1, 2, PRIMARY, ['A']), ...range(3, 5, PRIMARY, ['A', 'B']), ...range(6, 8, MIDDLE, ['A'])],
    routes: [['Bhartaul Route', ['Bhartaul Chowk', 'Post Office', 'Milk Dairy']], ['City Route', ['Bus Stand', 'Railway Colony', 'Civil Lines']]]
  },
  {
    code: 'SUNRISE01', name: 'Sunrise Demo Public School', shortName: 'SPS', type: 'secondary', board: 'CBSE', medium: 'English',
    plan: 'premium', monthsLeft: 18, color: '#0d9488', principal: 'Mr Anand Kapoor', phone: '9000020000',
    address: { line1: 'Sector 45', village: 'Gurgaon', taluka: 'Gurgaon', district: 'Gurugram', state: 'Haryana', pincode: '122003' },
    location: { lat: 28.44, lng: 77.06 }, tuition: 3600, classes: [...range(1, 5, PRIMARY, ['A']), ...range(6, 8, MIDDLE, ['A', 'B']), ...range(9, 10, HIGH, ['A'])],
    routes: [['Sector 45 Route', ['Sector 45 Market', 'Sector 46', 'Huda Park']], ['Sohna Road Route', ['Subhash Chowk', 'Sohna Road', 'Badshahpur']], ['Old City Route', ['Bus Stand', 'Sadar Bazaar']]]
  },
  {
    code: 'SARASWATI1', name: 'Saraswati Demo Inter College', shortName: 'SIC', type: 'higher_secondary', board: 'State Board', medium: 'Hindi',
    plan: 'enterprise', monthsLeft: null, color: '#7c3aed', principal: 'Mrs Kavita Saxena', phone: '9000030000',
    address: { line1: 'Station Road', village: 'Lucknow', taluka: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
    location: { lat: 26.85, lng: 80.94 }, tuition: 3800, classes: [...range(6, 8, MIDDLE, ['A']), ...range(9, 10, HIGH, ['A', 'B']), ...range(11, 12, SENIOR, ['A'])],
    routes: [['Alambagh Route', ['Alambagh', 'Charbagh', 'Station Road']], ['Gomti Nagar Route', ['Patrakarpuram', 'Hazratganj']]]
  }
];

module.exports = {
  PASSWORDS, SCHOOLS,
  BOYS: ['Aarav', 'Vivaan', 'Aditya', 'Arjun', 'Rohan', 'Kabir', 'Ishaan', 'Dev', 'Karan', 'Nikhil', 'Yash', 'Manish', 'Harsh', 'Rahul', 'Amit', 'Sahil', 'Imran', 'Varun', 'Gaurav', 'Ankit'],
  GIRLS: ['Ananya', 'Diya', 'Priya', 'Kavya', 'Isha', 'Riya', 'Sneha', 'Pooja', 'Neha', 'Simran', 'Aisha', 'Tanvi', 'Meera', 'Nisha', 'Shreya', 'Anjali', 'Khushi', 'Payal', 'Sakshi', 'Muskan'],
  LAST: ['Sharma', 'Verma', 'Singh', 'Gupta', 'Yadav', 'Mishra', 'Khan', 'Patel', 'Chauhan', 'Saxena', 'Kumar', 'Tiwari', 'Rathore', 'Joshi', 'Ansari', 'Maurya', 'Agarwal', 'Pandey', 'Kashyap', 'Srivastava'],
  FATHERS: ['Rajesh', 'Suresh', 'Mahesh', 'Vijay', 'Sanjay', 'Ramesh', 'Dinesh', 'Anil', 'Sunil', 'Manoj', 'Salim', 'Prakash', 'Ashok', 'Naveen', 'Deepak'],
  MOTHERS: ['Sunita', 'Anita', 'Rekha', 'Geeta', 'Seema', 'Kiran', 'Lata', 'Shabnam', 'Usha', 'Manju', 'Poonam', 'Savita', 'Asha', 'Nirmala', 'Babita'],
  HINDI: { boys: ['आरव', 'प्रह्लाद', 'सिद्धार्थ', 'कृष्णा', 'लक्ष्मण'], girls: ['अनन्या', 'श्रद्धा', 'दिव्या', 'लक्ष्मी', 'प्रज्ञा'], last: ['शर्मा', 'मिश्रा', 'त्रिपाठी', 'द्विवेदी', 'श्रीवास्तव'], fathers: ['राजेश', 'सुरेश', 'विष्णु', 'कृष्णकांत'], mothers: ['सुनीता', 'लक्ष्मी', 'सरस्वती', 'पुष्पा'] },
  JOBS: ['Farmer', 'Shop Owner', 'Teacher', 'Driver', 'Engineer', 'Electrician', 'Bank Clerk', 'Tailor', 'Police Constable', 'Nurse', 'Business'],
  TEACHERS: [
    ['Ramesh', 'Tiwari', 'male', 'head_teacher', 'M.A., B.Ed', 42000], ['Sunita', 'Rawat', 'female', 'teacher', 'M.Sc., B.Ed', 34000], ['Prakash', 'Dubey', 'male', 'teacher', 'M.A., B.Ed', 32000],
    ['Farah', 'Naqvi', 'female', 'teacher', 'M.A. English, B.Ed', 33000], ['Vikram', 'Bisht', 'male', 'teacher', 'M.Sc., B.Ed', 35000], ['Neelam', 'Arora', 'female', 'teacher', 'MCA', 31000],
    ['Harish', 'Pathak', 'male', 'teacher', 'M.A., B.Ed', 30000], ['Jyoti', 'Solanki', 'female', 'assistant_teacher', 'B.Sc., B.Ed', 24000], ['Mohan', 'Negi', 'male', 'assistant_teacher', 'B.A., B.Ed', 23000],
    ['Rachna', 'Bhatt', 'female', 'teacher', 'M.Com., B.Ed', 29000], ['Suresh', 'Lohani', 'male', 'assistant_teacher', 'B.P.Ed', 22000], ['Alka', 'Chandra', 'female', 'vice_principal', 'M.Ed', 48000]
  ],
  OFFICE: { accountant: ['Naresh Goel', 'Ritu Bansal', 'Sudhir Jain'], librarian: ['Kamla Devi', 'Peter Dsouza', 'Shalini Roy'], receptionist: ['Pinky Sethi', 'Nancy Thomas', 'Rubina Sheikh'], transport_manager: ['Balwant Rana', 'Gopal Das', 'Jaspal Gill'] },
  BOOKS: [
    ['Godan', 'Premchand', 'Hindi Literature', 180], ['Gaban', 'Premchand', 'Hindi Literature', 160], ['Panchatantra Stories', 'Vishnu Sharma', 'Stories', 150], ['Wings of Fire', 'A.P.J. Abdul Kalam', 'Biography', 250],
    ['Malgudi Days', 'R.K. Narayan', 'Stories', 220], ['The Jungle Book', 'Rudyard Kipling', 'Stories', 199], ['Discovery of India', 'Jawaharlal Nehru', 'History', 399], ['My Experiments with Truth', 'M.K. Gandhi', 'Biography', 120],
    ['Gitanjali', 'Rabindranath Tagore', 'Poetry', 140], ['Mathematics Made Easy', 'Demo Press', 'Mathematics', 320], ['Science Encyclopedia', 'Demo Press', 'Science', 650], ['Atlas of the World', 'Demo Press', 'Geography', 480],
    ['English Grammar Practice', 'Demo Press', 'English', 280], ['Hindi Vyakaran', 'Demo Press', 'Hindi', 210], ['Computer Basics', 'Demo Press', 'Computer', 300], ['General Knowledge', 'Demo Press', 'Reference', 175],
    ['Tenali Raman Tales', 'Demo Press', 'Stories', 130], ['Akbar and Birbal', 'Demo Press', 'Stories', 130], ['Alice in Wonderland', 'Lewis Carroll', 'Stories', 199], ['Treasure Island', 'R.L. Stevenson', 'Stories', 210]
  ],
  HOMEWORK: [['Learn and write chapter 4 answers', 'Write the answers of questions 1 to 6 in your notebook.'], ['Practice worksheet', 'Solve all the sums on the worksheet given in class.'], ['Draw and label the diagram', 'Use a pencil and label every part neatly.'], ['Read the lesson aloud', 'Read the lesson twice and underline new words.'], ['Prepare for the class test', 'The test covers the last two chapters.'], ['Project work', 'Make a chart on a topic of your choice.']],
  NOTICES: [
    ['Parent-teacher meeting', 'The parent-teacher meeting is on Saturday from 9 am to 12 noon. Please bring the student diary.', 'event', ['all'], true],
    ['Pay fees by the 10th', 'Please pay the monthly fee by the 10th at the school office. Overdue fees can hold the admit card.', 'fees', ['parents', 'students'], false],
    ['Annual sports day practice', 'Practice starts at 3 pm every day this week. Wear sports shoes.', 'event', ['students', 'teachers'], false],
    ['Winter uniform', 'All students must come in the winter uniform from this week.', 'circular', ['all'], false],
    ['Staff meeting', 'All staff meet in the library on Friday at 2:30 pm.', 'general', ['staff', 'teachers'], false],
    ['Library books due', 'Return all overdue library books before the holidays.', 'general', ['students', 'parents'], false],
    ['Submit marks', 'Teachers should finish entering unit test marks by the end of the week.', 'exam', ['teachers'], true]
  ],
  ENQUIRIES: ['Aryan Mehta', 'Tara Bose', 'Zoya Malik', 'Kunal Rawal', 'Pihu Grover', 'Ayaan Qureshi', 'Mahi Thakur', 'Reyansh Nair', 'Sara Pinto', 'Om Prajapati'],
  TICKETS: [
    ['transport', 'urgent', 'Bus is late every morning', 'The bus has reached the stop 20 minutes late for three days.', 'open'],
    ['fees', 'normal', 'Receipt not received', 'I paid the fee at the counter last week but did not get the printed receipt.', 'in_progress'],
    ['academic', 'normal', 'Extra help needed in Mathematics', 'Please suggest extra classes or practice sheets.', 'resolved'],
    ['facility', 'normal', 'Water cooler not working', 'The water cooler near the ground floor is not working.', 'closed'],
    ['other', 'normal', 'Change of address', 'We have moved. Please tell me which documents are needed.', 'open']
  ],
  VISITORS: [['Mohit Anand', 'meeting', 'Principal'], ['Geeta Rani', 'fees', 'Accountant'], ['Express Courier', 'delivery', 'Office'], ['Stationery Supplier', 'vendor', 'Accountant'], ['Ravi Menon', 'admission', 'Reception'], ['Lalita Kumari', 'interview', 'Principal'], ['Sanjeev Puri', 'meeting', 'Class Teacher']],
  EXPENSES: [['electricity', 'Electricity bill', 6200, 'Power Department'], ['water', 'Water bill', 1400, 'Water Department'], ['stationery', 'Registers and chalk', 2300, 'Demo Stationers'], ['maintenance', 'Classroom repairs', 3800, 'Local Contractor'], ['transport', 'Diesel for buses', 14500, 'Fuel Station']],
  SCHOLARSHIPS: [['Merit Scholarship', 'merit', 5000, 'school', '80% or more in the half-yearly exam'], ['Need Based Support', 'need_based', 3000, 'trust', 'Family income below ₹2 lakh a year'], ['Sports Talent Award', 'sports', 2500, 'school', 'Played at district level or above']],
  REMARKS: ['Works hard and helps others.', 'Good progress this session. Keep it up.', 'Needs more practice in Mathematics.', 'Active in class and polite.', 'Should read more every day.', 'Excellent work in all subjects.']
};
