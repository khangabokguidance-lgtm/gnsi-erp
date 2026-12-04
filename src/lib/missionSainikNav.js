// Navigation map for the Mission Sainik app shell: [tab id, icon, label].
export const NAV_GROUPS = [
  { title: 'Plan', items: [['overview', '🏠', 'Home'], ['notices', '📢', 'Notices'], ['schedule', '📅', 'Schedule'], ['mock', '🎯', 'Mock series'], ['allotment', '👥', 'Allotment'], ['syllabus', '📘', 'Syllabus'], ['pyq', '📚', 'Sainik PYQs'], ['panel', '🧑‍🏫', 'Panel'], ['students', '🎓', 'Students'], ['rollcall', '📋', 'Roll call']] },
  { title: 'My work', items: [['approve', '✔️', 'Approve today'], ['league', '🏆', 'Teacher League'], ['mine', '✅', 'Tasks'], ['material', '📚', 'Study material']] },
  // Practice Maker is its own area, apart from the Pre Mock papers: practice sets are PB-NN, Pre Mock tests are PMT-NN.
  { title: 'Practice Maker', items: [['practice', '🗂️', 'Practice bank'], ['practicebuilder', '🧩', 'Practice Maker'], ['practicepreview', '👁️', 'Teacher preview'], ['practicekey', '🔑', 'Answer key'], ['instbank', '🏛️', 'Institute bank']] },
  { title: 'Build papers', items: [['prebuilder', '🧱', 'Pre Mock'], ['megabuilder', '🏗️', 'Mega Mock'], ['dailybuilder', '🗓️', 'Daily Test'], ['admit', '🪪', 'Admit cards'], ['arrange', '🪑', 'Exam arrangement'], ['omr', '⭕', 'OMR sheets'], ['desk', '🖥️', 'Computer desk']] },
  { title: 'Results', items: [['marks', '📝', 'Class test marks'], ['mockmarks', '✍️', 'Mock marks'], ['studentres', '🧑‍🎓', 'Student results'], ['groups', '🧮', 'Merit groups'], ['prizes', '🥇', 'Prizes'], ['premock', '📊', 'Pre analyzer'], ['megamock', '📈', 'Mega analyzer'], ['activity', '🏃', 'Teachers'], ['certs', '🏆', 'Certificates'], ['insights', '💡', 'Insights']] },
  { title: 'Help', items: [['guide', '❓', 'How to use'], ['admin', '⚙️', 'Admin']] },
]
