'use strict';

const StudentModel = require('./Student');
const TeacherModel = require('./Teacher');
const { ClassModel, AttendanceModel, TeacherAttendanceModel } = require('./Class');
const { FeeStructureModel, FeePaymentModel } = require('./Fees');
const { ExamModel, ResultModel } = require('./Exam');
const {
  HomeworkModel, NoticeBoardModel, LeaveModel,
  TimetableModel, ExpenseModel, ScholarshipModel
} = require('./Misc');
const NotificationModel = require('./Notification');
const OnlinePaymentModel = require('./OnlinePayment');
const {
  TicketModel, VisitorModel, GatePassModel, FinalReportModel, CoScholasticModel
} = require('./FrontDesk');
const {
  EnquiryModel, CalendarModel, BookModel, BookIssueModel, TransportRouteModel, ReceiptModel
} = require('./Operations');

/**
 * Register all tenant models on a given Mongoose connection.
 * Returns an object with all models for that tenant.
 */
const getTenantModels = (connection) => {
  return {
    Student: StudentModel(connection),
    Teacher: TeacherModel(connection),
    Class: ClassModel(connection),
    Attendance: AttendanceModel(connection),
    TeacherAttendance: TeacherAttendanceModel(connection),
    FeeStructure: FeeStructureModel(connection),
    FeePayment: FeePaymentModel(connection),
    Exam: ExamModel(connection),
    Result: ResultModel(connection),
    Homework: HomeworkModel(connection),
    NoticeBoard: NoticeBoardModel(connection),
    Leave: LeaveModel(connection),
    Timetable: TimetableModel(connection),
    Expense: ExpenseModel(connection),
    Scholarship: ScholarshipModel(connection),
    Notification: NotificationModel(connection),
    Enquiry: EnquiryModel(connection),
    CalendarEvent: CalendarModel(connection),
    Book: BookModel(connection),
    BookIssue: BookIssueModel(connection),
    TransportRoute: TransportRouteModel(connection),
    Receipt: ReceiptModel(connection),
    OnlinePayment: OnlinePaymentModel(connection),
    Ticket: TicketModel(connection),
    Visitor: VisitorModel(connection),
    GatePass: GatePassModel(connection),
    FinalReport: FinalReportModel(connection),
    CoScholastic: CoScholasticModel(connection)
  };
};

module.exports = getTenantModels;
