/**
 * Access rules for the /api routes declared in server.js.
 *
 * Guards are registered on the same paths and before the handlers, so Express
 * matches them exactly like the routes they protect.
 */
const ADMIN = ['ADMIN', 'SUPER_ADMIN'];
const STAFF = ['ADMIN', 'SUPER_ADMIN', 'INSTRUCTOR'];

export const GUARDED_ROUTES = [
  // Platform configuration and secrets
  ['get', '/api/live-platform-config', ADMIN],
  ['put', '/api/live-platform-config', ADMIN],
  ['get', '/api/payment-gateways', ADMIN],
  ['put', '/api/payment-gateways', ADMIN],
  ['put', '/api/media-settings', ADMIN],
  ['put', '/api/rewards-config', ADMIN],
  ['put', '/api/static-pages/:slug', ADMIN],

  // Personal data
  ['get', '/api/users', STAFF],
  ['get', '/api/careers/applications', ADMIN],
  ['get', '/api/admin/user/:userId/enrollments', ADMIN],

  // Money and credits
  ['post', '/api/admin/enroll-student', ADMIN],
  ['post', '/api/course-payments', ADMIN],
  ['patch', '/api/course-payments/:paymentId', ADMIN],
  ['delete', '/api/course-payments/:paymentId', ADMIN],
  ['delete', '/api/course-payments/by-student/:studentId/:courseId', ADMIN],
  ['delete', '/api/course-payments/by-course/:courseId', ADMIN],
  ['post', '/api/instructor-payouts', ADMIN],
  ['patch', '/api/instructor-payouts/:payoutId', ADMIN],
  ['delete', '/api/instructor-payouts/:payoutId', ADMIN],
  ['post', '/api/credits/options', ADMIN],
  ['patch', '/api/credits/options/:id', ADMIN],
  ['post', '/api/credits/adjust', STAFF],
  ['post', '/api/discounts', STAFF],
  ['put', '/api/discounts/:id', STAFF],
  ['delete', '/api/discounts/:id', STAFF],

  // Content management
  ['post', '/api/courses', STAFF],
  ['put', '/api/courses/:courseId', STAFF],
  ['delete', '/api/courses/:courseId', STAFF],
  ['post', '/api/blog-posts', STAFF],
  ['put', '/api/blog-posts/:id', STAFF],
  ['delete', '/api/blog-posts/:id', STAFF],
  ['post', '/api/assignments', STAFF],
  ['put', '/api/assignments/:assignmentId', STAFF],
  ['delete', '/api/assignments/:assignmentId', STAFF],
  ['put', '/api/assignment-submissions/:submissionId/grade', STAFF],
  ['post', '/api/live-classes', STAFF],
  ['patch', '/api/live-classes/:id/status', STAFF],
  ['delete', '/api/certificates/:id', STAFF]
];

export const registerApiGuards = (app, { requireAuth, requireRole }) => {
  for (const [method, path, roles] of GUARDED_ROUTES) {
    app[method](path, requireAuth, requireRole(...roles));
  }
};

const roleOf = (viewer) => String(viewer?.role || '').trim().toUpperCase();
export const isAdminViewer = (viewer) => ADMIN.includes(roleOf(viewer));
export const isStaffViewer = (viewer) => STAFF.includes(roleOf(viewer));

const sameId = (a, b) => a !== undefined && a !== null && b !== undefined && b !== null && String(a) === String(b);

/** What a given viewer may see of a mapped user. */
export const visibleUser = (user, viewer) => {
  if (isAdminViewer(viewer) || sameId(user.id, viewer?.id)) return user;

  if (isStaffViewer(viewer)) {
    const { nationalId, phone, phoneCountryCode, notes, gender, ...rest } = user;
    return rest;
  }

  const base = { id: user.id, role: user.role, name: '', email: '', enrolledCourses: [], credits: 0, streak: 0 };
  if (user.role !== 'INSTRUCTOR') return base;
  return {
    ...base,
    name: user.name,
    avatar: user.avatar,
    specialization: user.specialization,
    bio: user.bio,
    yearsOfExperience: user.yearsOfExperience,
    portfolioUrl: user.portfolioUrl,
    socialLinks: user.socialLinks,
    certifications: user.certifications
  };
};

/** Trim the /api/bootstrap payload to what the viewer may see. */
export const filterBootstrapForViewer = (data, viewer) => {
  if (isAdminViewer(viewer)) return data;
  const staff = isStaffViewer(viewer);
  const own = (rows, key) => rows.filter((row) => sameId(row[key], viewer?.id));

  return {
    ...data,
    users: data.users.map((user) => visibleUser(user, viewer)),
    coursePayments: data.coursePayments.filter(
      (row) => sameId(row.studentId, viewer?.id) || (staff && sameId(row.instructorId, viewer?.id))
    ),
    instructorPayouts: own(data.instructorPayouts, 'instructorId'),
    attendance: staff ? data.attendance : own(data.attendance, 'userId'),
    certificates: staff ? data.certificates : own(data.certificates, 'userId'),
    creditTransactions: staff ? data.creditTransactions : own(data.creditTransactions, 'userId'),
    creditRedemptions: staff ? data.creditRedemptions : own(data.creditRedemptions, 'userId'),
    liveClasses: staff ? data.liveClasses : data.liveClasses.map(({ hostUrl, ...row }) => row),
    livePlatformConfig: data.livePlatformConfig && {
      ...data.livePlatformConfig,
      zoomClientId: '',
      zoomClientSecret: '',
      zoomAccountId: '',
      zoomUserId: '',
      googleSaEmail: '',
      googleSaKey: '',
      googleCalendarId: ''
    }
  };
};
