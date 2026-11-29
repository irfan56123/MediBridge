const asyncHandler = require('express-async-handler');
const Patient = require('../models/Patient');
const User = require('../models/User');

const getOrCreatePatientProfile = async (user) => {
  let patient = await Patient.findOne({ user: user._id });
  if (patient) return patient;
  try {
    patient = await Patient.create({ user: user._id });
  } catch (error) {
    if (error.code !== 11000) throw error;
    patient = await Patient.findOne({ user: user._id });
  }
  if (patient && String(user.profileRef || '') !== String(patient._id)) {
    user.profileRef = patient._id;
    await user.save({ validateBeforeSave: false });
  }
  return patient;
};

// @desc    Get all patients (staff use - search, list)
// @route   GET /api/patients
// @access  Private/Staff
const getPatients = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.assignedDoctor) filter.assignedDoctor = req.query.assignedDoctor;
  if (req.query.isAdmitted !== undefined) filter.isAdmitted = req.query.isAdmitted === 'true';
  if (req.user.role !== 'admin') {
    const activePatientIds = await User.find({ role: 'patient', isActive: true }).distinct('_id');
    filter.user = { $in: activePatientIds };
  }

  if (req.query.search?.trim()) {
    const escapedSearch = req.query.search.trim().slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const searchPattern = new RegExp(escapedSearch, 'i');
    const matchingUsers = await User.find({
      role: 'patient',
      $or: [{ name: searchPattern }, { email: searchPattern }],
    }).select('_id').lean();
    filter.$or = [
      { user: { $in: matchingUsers.map((user) => user._id) } },
      { registrationNumber: searchPattern },
    ];
  }

  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;

  let query = Patient.find(filter).populate('user', 'name email phone avatar gender dateOfBirth isActive role');

  if (req.query.search) {
    const patients = await query.sort('-createdAt').lean();
    return res.json({ success: true, count: patients.length, data: patients });
  }

  const total = await Patient.countDocuments(filter);
  const patients = await query
    .sort('-createdAt')
    .skip((page - 1) * limit)
    .limit(limit);

  res.json({ success: true, count: patients.length, total, page, pages: Math.ceil(total / limit), data: patients });
});

// @desc    Get single patient full profile
// @route   GET /api/patients/:id
// @access  Private
const getPatientById = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id)
    .populate('user', 'name email phone avatar gender dateOfBirth address')
    .populate('assignedDoctor')
    .populate('currentBed');
  if (!patient) {
    res.status(404);
    throw new Error('Patient not found');
  }
  res.json({ success: true, data: patient });
});

// @desc    Get logged-in patient's own profile
// @route   GET /api/patients/me/profile
// @access  Private/Patient
const getMyPatientProfile = asyncHandler(async (req, res) => {
  const patient = await getOrCreatePatientProfile(req.user)
    .populate('user', 'name email phone avatar gender dateOfBirth address')
    .populate({ path: 'assignedDoctor', populate: { path: 'user', select: 'name' } });
  if (!patient) {
    res.status(404);
    throw new Error('Patient profile not found');
  }
  res.json({ success: true, data: patient });
});

// @desc    Update patient medical info (staff) or own info (patient)
// @route   PUT /api/patients/:id
// @access  Private
const updatePatient = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) {
    res.status(404);
    throw new Error('Patient not found');
  }

  if (req.user.role === 'patient' && String(patient.user) !== String(req.user._id)) {
    res.status(403);
    throw new Error('You can only update your own profile');
  }

  // Patients can only edit limited fields; staff can edit everything
  const allowedForPatient = ['emergencyContact', 'insurance', 'allergies', 'currentMedications'];
  const updates = req.user.role === 'patient'
    ? Object.fromEntries(Object.entries(req.body).filter(([k]) => allowedForPatient.includes(k)))
    : req.body;

  Object.assign(patient, updates);
  await patient.save();
  res.json({ success: true, data: patient });
});

// @desc    Assign a doctor to a patient
// @route   PUT /api/patients/:id/assign-doctor
// @access  Private/Staff
const assignDoctor = asyncHandler(async (req, res) => {
  const patient = await Patient.findById(req.params.id);
  if (!patient) {
    res.status(404);
    throw new Error('Patient not found');
  }
  patient.assignedDoctor = req.body.doctorId;
  await patient.save();
  res.json({ success: true, data: patient });
});

module.exports = { getPatients, getPatientById, getMyPatientProfile, updatePatient, assignDoctor };
