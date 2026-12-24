import mongoose from 'mongoose';

const WorkspaceSchema = new mongoose.Schema(
  {
    workspaceKey: { type: String, required: true, unique: true, index: true },
    activeBookId: { type: String, default: null },
    studyingBooks: { type: [String], default: [] },
    completedPassages: [
      {
        referenceKey: String,
        normalizedRef: String,
        bookId: String,
        completedAt: { type: Date, default: Date.now }
      }
    ],
    unresolvedQuestions: [
      {
        id: String,
        bookId: String,
        ref: String,
        question: String,
        resolved: { type: Boolean, default: false },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    discoveries: [
      {
        id: String,
        bookId: String,
        ref: String,
        note: String,
        createdAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

const BookBackgroundSchema = new mongoose.Schema(
  {
    workspaceKey: { type: String, required: true, index: true },
    bookId: { type: String, required: true },
    bookName: { type: String, required: true },
    report: { type: mongoose.Schema.Types.Mixed, required: true },
    sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
    researchStatus: { type: String, default: 'ok' },
    modelUsed: { type: String, default: '' }
  },
  { timestamps: true }
);
BookBackgroundSchema.index({ workspaceKey: 1, bookId: 1 }, { unique: true });

const QaSessionSchema = new mongoose.Schema(
  {
    workspaceKey: { type: String, required: true, index: true },
    bookId: { type: String, default: null },
    title: { type: String, default: 'Study Q&A' },
    messages: [
      {
        role: { type: String, enum: ['user', 'assistant'], required: true },
        content: { type: String, required: true },
        structuredAnswer: { type: mongoose.Schema.Types.Mixed, default: null },
        verifiedScripture: { type: [mongoose.Schema.Types.Mixed], default: [] },
        sources: { type: [mongoose.Schema.Types.Mixed], default: [] },
        researchStatus: { type: String, default: 'ok' },
        modelUsed: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

const AnalysisJobSchema = new mongoose.Schema(
  {
    workspaceKey: { type: String, required: true, index: true },
    referenceInput: { type: String, required: true },
    normalizedRef: { type: String, required: true },
    bookIds: { type: [String], default: [] },
    verseCount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['queued', 'running', 'paused_rate_limit', 'completed', 'failed'],
      default: 'queued'
    },
    errorMessage: { type: String, default: null },
    modelUsed: { type: String, default: '' },
    fallbackUsed: { type: Boolean, default: false },
    totalChunks: { type: Number, default: 1 },
    completedChunks: { type: Number, default: 0 },
    chunks: { type: [mongoose.Schema.Types.Mixed], default: [] },
    synthesis: { type: mongoose.Schema.Types.Mixed, default: null },
    finalReport: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  { timestamps: true }
);

const StudyNoteSchema = new mongoose.Schema(
  {
    workspaceKey: { type: String, required: true, index: true },
    bookId: { type: String, required: true },
    referenceKey: { type: String, required: true },
    normalizedRef: { type: String, required: true },
    userObservations: { type: String, default: '' },
    userInterpretation: { type: String, default: '' },
    userApplication: { type: String, default: '' },
    userNotes: { type: String, default: '' },
    status: { type: String, enum: ['studying', 'completed'], default: 'studying' },
    compareResult: { type: mongoose.Schema.Types.Mixed, default: null }
  },
  { timestamps: true }
);
StudyNoteSchema.index({ workspaceKey: 1, referenceKey: 1 }, { unique: true });

const ResearchCacheSchema = new mongoose.Schema(
  {
    cacheKey: { type: String, required: true, unique: true, index: true },
    query: { type: String, required: true },
    domainsHash: { type: String, required: true },
    results: { type: [mongoose.Schema.Types.Mixed], default: [] },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } }
  },
  { timestamps: true }
);

const DailyQuotaSchema = new mongoose.Schema({
  dateKey: { type: String, required: true, unique: true, index: true },
  aiCalls: { type: Number, default: 0 },
  searchCalls: { type: Number, default: 0 }
});

export const Workspace = mongoose.models.Workspace || mongoose.model('Workspace', WorkspaceSchema);
export const BookBackground = mongoose.models.BookBackground || mongoose.model('BookBackground', BookBackgroundSchema);
export const QaSession = mongoose.models.QaSession || mongoose.model('QaSession', QaSessionSchema);
export const AnalysisJob = mongoose.models.AnalysisJob || mongoose.model('AnalysisJob', AnalysisJobSchema);
export const StudyNote = mongoose.models.StudyNote || mongoose.model('StudyNote', StudyNoteSchema);
export const ResearchCache = mongoose.models.ResearchCache || mongoose.model('ResearchCache', ResearchCacheSchema);
export const DailyQuota = mongoose.models.DailyQuota || mongoose.model('DailyQuota', DailyQuotaSchema);

