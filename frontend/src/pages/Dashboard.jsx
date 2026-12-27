import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Line,
  LineChart,
} from 'recharts'
import { useNavigate } from 'react-router-dom'
import {
  Files,
  Layers,
  ClipboardList,
  ChartNoAxesCombined,
  Upload,
  BookOpen,
  Activity,
  MessageCircle,
  Star,
  CheckCheck,
  NotepadText,
  Lightbulb,
  ArrowUpRight,
  CalendarDays,
} from 'lucide-react'
import { motion } from 'framer-motion'
import { useApp } from '../context/AppContext'
import { useLoad } from '../hooks/useLoad'
import { useStudy } from '../components/StudyTools'
import { Empty, More, Progress, Wait } from '../components/UI'
import { DocRow } from './Documents'
import { date, time } from '../utils'
import tutor from '../assets/tutor.svg'
const activityIcons = {
  upload: Upload,
  cards: Layers,
  review: CheckCheck,
  score: Star,
  quiz: ClipboardList,
  chat: MessageCircle,
  summary: NotepadText,
  concept: Lightbulb,
}
export default function Dashboard() {
  const { user } = useApp(),
    open = useStudy(),
    go = useNavigate()
  const summary = useLoad('/dashboard/overview'),
    activities = useLoad('/dashboard/activity'),
    analytics = useLoad('/dashboard/analytics?offset=' + new Date().getTimezoneOffset())
  const data = summary.data
  const refresh = () => [summary, activities, analytics].forEach((s) => s.reload())
  if (!data) return <Wait state={summary} />
  const stats = [
    [Files, 'Total documents', data.documents, 'violet'],
    [Layers, 'Total flashcards', data.cards, 'blue'],
    [ClipboardList, 'Total quizzes', data.quizzes, 'orange'],
    [ChartNoAxesCombined, 'Average quiz score', data.attempts ? data.average + '%' : '—', 'green'],
  ]
  const actions = [
    [Upload, 'Upload document', 'upload'],
    [Layers, 'Generate flashcards', 'cards'],
    [ClipboardList, 'Create quiz', 'quiz'],
    [BookOpen, 'Continue learning', 'continue'],
  ]
  const learned = Math.round((100 * data.learned) / (data.cards || 1))
  return (
    <motion.div className="stack page" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}>
      <div className="row">
        <h1>Dashboard</h1>
        <span className="subdate">
          <CalendarDays size={16} />
          {date(Date.now())}
        </span>
      </div>
      <section className="hero">
        <div>
          <h2>
            Welcome back, <span>{user.name.split(/\s+/)[0]}!</span>
          </h2>
          <p>Ready to learn something new?</p>
        </div>
        <img src={tutor} alt="" />
      </section>
      <div className="statgrid">
        {stats.map(([I, label, value, tone]) => (
          <div className="stat panel" key={label}>
            <span className={'tile ' + tone}>
              <I size={22} />
            </span>
            <div>
              <p>{label}</p>
              <strong>{value}</strong>
            </div>
          </div>
        ))}
      </div>
      <section>
        <h2 className="mb-3">Quick actions</h2>
        <div className="actions">
          {actions.map(([I, label, type]) => (
            <button
              className="panel"
              key={type}
              onClick={() =>
                type === 'continue' && data.last
                  ? go('/documents/' + data.last._id)
                  : open(type === 'continue' ? 'upload' : type)
              }
            >
              <I size={19} />
              {label}
              <ArrowUpRight className="ml-auto" size={15} />
            </button>
          ))}
        </div>
      </section>
      <div className="dashboardgrid">
        <section className="panel">
          <div className="row">
            <h2>Recent documents</h2>
            <More to="/documents" />
          </div>
          {data.recent.length ? (
            data.recent.map((d) => <DocRow key={d._id} doc={d} refresh={refresh} />)
          ) : (
            <Empty icon={Files} title="No documents yet" body="Upload a PDF to start your collection.">
              <button className="link" onClick={() => open('upload')}>
                Upload your first PDF
              </button>
            </Empty>
          )}
        </section>
        <section className="panel">
          <h2>Recent activity</h2>
          {!activities.data ? (
            <Wait state={activities} />
          ) : activities.data.length ? (
            <div className="activity">
              {activities.data.slice(0, 4).map((a) => {
                const I = activityIcons[a.kind]
                return (
                  <div key={a._id}>
                    <span className="tile">
                      <I size={16} />
                    </span>
                    <div className="min-w-0">
                      <b>{a.title}</b>
                      <p className="fine truncate">{a.detail}</p>
                    </div>
                    <small title={date(a.createdAt)}>
                      {date(a.createdAt) === date(Date.now())
                        ? time(a.createdAt)
                        : date(a.createdAt).slice(0, -5)}
                    </small>
                  </div>
                )
              })}
            </div>
          ) : (
            <Empty
              icon={Activity}
              title="Your study timeline"
              body="Uploads, reviews and quiz scores will appear here."
            />
          )}
        </section>
      </div>
      {!analytics.data ? (
        <Wait state={analytics} />
      ) : (
        <div className="dashboardgrid">
          <Chart
            title="Weekly learning activity"
            items={analytics.data.weekly.map((d) => ({
              ...d,
              label: new Date(d.date).toLocaleDateString('en-US', { weekday: 'short' }),
            }))}
          />
          <Chart
            title="Quiz performance"
            scores
            items={analytics.data.scores.map((d, i) => ({ ...d, label: '#' + (i + 1) }))}
          />
        </div>
      )}
      <section className="panel">
        <div className="row mb-3">
          <div>
            <h2>Flashcard progress</h2>
            <p className="fine">
              {data.learned} of {data.cards} learned
            </p>
          </div>
          <More to="/flashcards">{learned}%</More>
        </div>
        <Progress value={learned} />
      </section>
    </motion.div>
  )
}
function Chart({ title, items, scores }) {
  const ChartComponent = scores ? LineChart : BarChart
  return (
    <section className="panel">
      <h2>{title}</h2>
      <p className="fine">{scores ? 'Scores for up to 10 recent attempts' : 'Study actions per day'}</p>
      {!items.length ? (
        <Empty
          icon={ChartNoAxesCombined}
          title="No scores yet"
          body="Complete a quiz to track your progress."
        />
      ) : (
        <div className="chart">
          <ResponsiveContainer width="100%" height="100%">
            <ChartComponent data={items} margin={{ top: 10, right: 12, left: -16 }}>
              <CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="4 4" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--muted)', fontSize: 11 }}
              />
              <YAxis
                allowDecimals={false}
                domain={scores ? [0, 100] : [0, (m) => Math.max(4, m)]}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--muted)', fontSize: 11 }}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: 12,
                  background: 'var(--surface)',
                  borderColor: 'var(--border)',
                }}
                cursor={{ fill: 'var(--tint)' }}
              />
              {scores ? (
                <Line
                  dataKey="percentage"
                  name="Score"
                  unit="%"
                  type="monotone"
                  stroke="var(--primary)"
                  strokeWidth={3}
                />
              ) : (
                <Bar
                  dataKey="count"
                  name="Actions"
                  maxBarSize={28}
                  fill="var(--primary)"
                  radius={[6, 6, 0, 0]}
                />
              )}
            </ChartComponent>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}
