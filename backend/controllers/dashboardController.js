const asyncHandler = require('express-async-handler');
const User = require('../models/User');
const Patient = require('../models/Patient');
const Doctor = require('../models/Doctor');
const Appointment = require('../models/Appointment');
const Invoice = require('../models/Invoice');
const Bed = require('../models/Bed');
const Medicine = require('../models/Medicine');
const LabTest = require('../models/LabTest');
const { ROLES, APPOINTMENT_STATUS, BED_STATUS, PAYMENT_STATUS } = require('../utils/constants');

// @desc    Admin overview dashboard - key metrics across the whole hospital
// @route   GET /api/dashboard/admin
// @access  Private/Admin
const getAdminDashboard = asyncHandler(async (req, res) => {
  const todayStart = new Date(new Date().setUTCHours(0, 0, 0, 0));
  const todayEnd = new Date(new Date().setUTCHours(23, 59, 59, 999));
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
  sevenDaysAgo.setUTCHours(0, 0, 0, 0);

  const [totalPatients, totalDoctors, totalStaff, totalAppointments, todayAppointments,
    totalBeds, occupiedBeds, revenueSummary, lowStockMedicines, pendingLabTests,
    appointmentsByStatus, weeklyTrend] = await Promise.all([
    Patient.countDocuments(),
    Doctor.countDocuments(),
    User.countDocuments({ role: { $ne: ROLES.PATIENT } }),
    Appointment.countDocuments(),
    Appointment.countDocuments({
      date: { $gte: todayStart, $lte: todayEnd },
    }),
    Bed.countDocuments(),
    Bed.countDocuments({ status: BED_STATUS.OCCUPIED }),
    Invoice.aggregate([
      { $group: {
        _id: null,
        totalRevenue: { $sum: { $ifNull: ['$amountPaid', 0] } },
        outstandingRevenue: {
          $sum: { $subtract: [{ $ifNull: ['$totalAmount', 0] }, { $ifNull: ['$amountPaid', 0] }] },
        },
      } },
    ]),
    Medicine.countDocuments({ isActive: true, $expr: { $lte: ['$stockQuantity', '$reorderLevel'] } }),
    LabTest.countDocuments({ status: { $in: ['requested', 'sample_collected', 'in_progress'] } }),
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Appointment.aggregate([
      { $match: { date: { $gte: sevenDaysAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$date' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const { totalRevenue = 0, outstandingRevenue = 0 } = revenueSummary[0] || {};

  res.json({
    success: true,
    data: {
      totalPatients,
      totalDoctors,
      totalStaff,
      totalAppointments,
      todayAppointments,
      totalBeds,
      occupiedBeds,
      availableBeds: totalBeds - occupiedBeds,
      totalRevenue,
      outstandingRevenue,
      lowStockMedicines,
      pendingLabTests,
      appointmentsByStatus,
      weeklyTrend,
    },
  });
});

// @desc    Doctor's own dashboard - their patients, today's schedule
// @route   GET /api/dashboard/doctor
// @access  Private/Doctor
const getDoctorDashboard = asyncHandler(async (req, res) => {
  const doctor = await Doctor.findOne({ user: req.user._id });
  if (!doctor) {
    res.status(404);
    throw new Error('Doctor profile not found');
  }

  const todayStart = new Date(new Date().setUTCHours(0, 0, 0, 0));
  const todayEnd = new Date(new Date().setUTCHours(23, 59, 59, 999));

  const [todayAppointments, upcomingAppointments, patientIds, pendingAppointments, completedToday] = await Promise.all([
    Appointment.find({ doctor: doctor._id, date: { $gte: todayStart, $lte: todayEnd } })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name avatar' } })
      .sort('startTime'),
    Appointment.find({
      doctor: doctor._id,
      date: { $gt: todayEnd },
      status: { $nin: [APPOINTMENT_STATUS.CANCELLED, APPOINTMENT_STATUS.NO_SHOW] },
    })
      .populate({ path: 'patient', populate: { path: 'user', select: 'name avatar' } })
      .sort('date startTime')
      .limit(5),
    Appointment.distinct('patient', {
      doctor: doctor._id,
      status: {
        $in: [APPOINTMENT_STATUS.CONFIRMED, APPOINTMENT_STATUS.IN_PROGRESS, APPOINTMENT_STATUS.COMPLETED],
      },
    }),
    Appointment.countDocuments({ doctor: doctor._id, status: APPOINTMENT_STATUS.PENDING }),
    Appointment.countDocuments({
      doctor: doctor._id,
      status: APPOINTMENT_STATUS.COMPLETED,
      date: { $gte: todayStart, $lte: todayEnd },
    }),
  ]);

  res.json({
    success: true,
      data: { todayAppointments, upcomingAppointments, totalPatients: patientIds.length, pendingAppointments, completedToday },
  });
});

// @desc    Patient's own dashboard - upcoming appointments, recent prescriptions
// @route   GET /api/dashboard/patient
// @access  Private/Patient
const getPatientDashboard = asyncHandler(async (req, res) => {
  const patient = await Patient.findOne({ user: req.user._id });
  if (!patient) {
    res.status(404);
    throw new Error('Patient profile not found');
  }

  const upcomingAppointments = await Appointment.find({
    patient: patient._id,
    date: { $gte: new Date() },
    status: { $in: [APPOINTMENT_STATUS.PENDING, APPOINTMENT_STATUS.CONFIRMED] },
  })
    .populate({ path: 'doctor', populate: { path: 'user', select: 'name avatar' } })
    .sort('date startTime')
    .limit(5);

  const unpaidInvoices = await Invoice.find({ patient: patient._id, paymentStatus: { $ne: PAYMENT_STATUS.PAID } });

  res.json({
    success: true,
    data: {
      upcomingAppointments,
      unpaidInvoicesCount: unpaidInvoices.length,
      totalOutstanding: unpaidInvoices.reduce((sum, inv) => sum + (inv.totalAmount - inv.amountPaid), 0),
    },
  });
});

module.exports = { getAdminDashboard, getDoctorDashboard, getPatientDashboard };
