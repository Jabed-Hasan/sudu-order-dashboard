<script setup lang="ts">
import { OPEN_STATUSES, ORDER_STATUSES, STATUS_LABELS, type OpenStatusCounts, type OrderStatus } from '@shared/orders';
import { computed } from 'vue';
import { dayOfMonth, formatShort, formatWeekday } from '@/lib/dates';
import { formatNumber, formatPercent, plural } from '@/lib/format';
import type { SavedView } from '@/stores/orders';
import { useOrdersStore } from '@/stores/orders';

/**
 * The figures a planner checks first: what is late, what is due soon, and how
 * work is spread across statuses. Every figure and bar is also a filter.
 */
const store = useOrdersStore();
const summary = computed(() => store.summary);

interface Kpi {
  id: string;
  label: string;
  value: string;
  sub: string;
  warn?: boolean;
  active: boolean;
  select: () => void;
}

const view = (id: SavedView) => ({ active: store.query.view === id, select: () => store.setView(id) });
const status = (id: OrderStatus) => ({ active: store.query.status === id, select: () => store.setStatusFilter(id) });

const kpis = computed<Kpi[]>(() => {
  const s = summary.value;
  if (!s) return [];
  return [
    { id: 'overdue', label: 'Overdue', value: formatNumber(s.overdue), sub: s.overdue ? 'need a decision today' : 'nothing is late', warn: s.overdue > 0, ...view('overdue') },
    { id: 'week', label: 'Due this week', value: formatNumber(s.dueThisWeek), sub: 'still open, next 7 days', ...view('week') },
    { id: 'open', label: 'Open orders', value: formatNumber(s.open), sub: `of ${formatNumber(s.total)} in total`, ...view('open') },
    {
      id: 'units',
      label: 'Units in production',
      value: formatNumber(s.unitsInProgress),
      sub: `across ${plural(s.byStatus.in_progress, 'running order')}`,
      ...status('in_progress'),
    },
    {
      id: 'ontime',
      label: 'Completed on time',
      value: formatPercent(s.onTimeRate),
      sub: `${formatNumber(s.completedOnTime)} of ${plural(s.byStatus.completed, 'completed order')}`,
      ...status('completed'),
    },
  ];
});

const total = (counts: OpenStatusCounts) => OPEN_STATUSES.reduce((sum, key) => sum + counts[key], 0);
const describe = (counts: OpenStatusCounts) =>
  OPEN_STATUSES.filter((key) => counts[key]).map((key) => `${counts[key]} ${STATUS_LABELS[key].toLowerCase()}`).join(', ') || 'no open orders';

/** The tallest column sets the scale; every column shares it so heights compare across days. */
const scaleMax = computed(() => {
  const s = summary.value;
  if (!s) return 1;
  return Math.max(1, total(s.dueSoon.overdue), ...s.dueSoon.days.map((day) => total(day.counts)));
});

/** Guide lines: one per order while the scale is small, otherwise four evenly spaced. */
const ticks = computed(() => {
  const max = scaleMax.value;
  const values = max <= 6 ? Array.from({ length: max }, (_, i) => i + 1) : [1, 2, 3, 4].map((i) => Math.round((max * i) / 4));
  return values.map((value) => ({ value, bottom: (value / max) * 100 }));
});

const bars = computed(() => {
  const s = summary.value;
  if (!s) return [];
  const columns = [{ key: 'late', counts: s.dueSoon.overdue }, ...s.dueSoon.days.map((day) => ({ key: day.date, counts: day.counts }))];
  const last = columns.length - 1;
  return columns.map((column, index) => {
    const late = index === 0;
    const count = total(column.counts);
    const weekday = late ? -1 : new Date(`${column.key}T00:00:00Z`).getUTCDay();
    return {
      key: column.key,
      index,
      total: count,
      // The empty space above a column grows with what it lacks, so its count label sits right on top of it.
      gap: scaleMax.value - count,
      late,
      today: index === 1,
      segments: OPEN_STATUSES.filter((key) => column.counts[key]).map((key) => ({ key, size: column.counts[key] })),
      weekend: weekday === 0 || weekday === 6,
      // The breakdown card opens toward the middle, so it never leaves the chart.
      align: index < 2 ? 'start' : index > last - 2 ? 'end' : 'mid',
      title: late ? 'Overdue' : `${index === 1 ? 'Today, ' : ''}${formatShort(column.key)}`,
      rows: OPEN_STATUSES.filter((key) => column.counts[key]).map((key) => ({ key, label: STATUS_LABELS[key], count: column.counts[key] })),
      top: late ? 'Late' : index === 1 ? 'Today' : dayOfMonth(column.key),
      bottom: late ? 'overdue' : formatWeekday(column.key),
      label: `${late ? 'Overdue' : formatShort(column.key)}: ${describe(column.counts)}. Select to filter.`,
    };
  });
});

const mix = computed(() => {
  const s = summary.value;
  if (!s) return [];
  return ORDER_STATUSES.map((key) => ({ key, label: STATUS_LABELS[key], count: s.byStatus[key], pct: Math.round((s.byStatus[key] / Math.max(1, s.total)) * 100) }));
});
</script>

<template>
  <section id="overview" aria-label="Overview">
    <div class="kpis">
      <template v-if="kpis.length">
        <button
          v-for="kpi in kpis"
          :key="kpi.id"
          type="button"
          class="kpi"
          :class="{ warn: kpi.warn, on: kpi.active }"
          :aria-pressed="kpi.active"
          @click="kpi.select()"
        >
          <span class="kl">{{ kpi.label }}</span><span class="kv">{{ kpi.value }}</span><span class="ks">{{ kpi.sub }}</span>
        </button>
      </template>
      <template v-else>
        <div v-for="i in 5" :key="i" class="kpi" aria-hidden="true">
          <span class="sk" style="width: 60%"></span><span class="sk" style="height: 30px; margin-top: 12px; width: 40%"></span>
        </div>
      </template>
    </div>

    <div class="ov2">
      <div class="card chart">
        <div class="ch">
          <h2>Due in the next {{ store.dueSoonDays }} days</h2>
          <p>
            <span v-for="key in OPEN_STATUSES" :key="key" class="key"><i class="dot" :class="key"></i>{{ STATUS_LABELS[key] }}</span>
          </p>
        </div>
        <div class="plot">
          <div class="guides" aria-hidden="true">
            <i v-for="tick in ticks" :key="tick.value" :style="{ bottom: `${tick.bottom}%` }"><span>{{ tick.value }}</span></i>
            <i class="base"><span>0</span></i>
          </div>
          <div class="bars" role="group" aria-label="Open orders by due date. Select a day to filter the list">
            <button
              v-for="bar in bars"
              :key="bar.key"
              type="button"
              class="bar"
              :class="[`ctip-${bar.align}`, { late: bar.late, today: bar.today, weekend: bar.weekend, on: store.query.day === bar.key }]"
              :style="{ '--i': bar.index }"
              :aria-pressed="store.query.day === bar.key"
              :aria-label="bar.label"
              @click="store.setDay(bar.key)"
            >
              <span class="bcol">
                <span class="track" aria-hidden="true"></span>
                <span class="gap" :style="{ flexGrow: bar.gap }"></span>
                <span class="n">{{ bar.total || '' }}</span>
                <span class="stk" :style="{ flexGrow: bar.total }">
                  <i v-for="segment in bar.segments" :key="segment.key" :class="segment.key" :style="{ flexGrow: segment.size }"></i>
                </span>
              </span>
              <span class="dl"><b>{{ bar.top }}</b>{{ bar.bottom }}</span>
              <span class="ctip" aria-hidden="true">
                <b>{{ bar.title }}</b>
                <span v-for="row in bar.rows" :key="row.key" class="tr"><i class="dot" :class="row.key"></i>{{ row.label }}<em>{{ row.count }}</em></span>
                <span v-if="bar.total" class="tr sum">Open orders<em>{{ bar.total }}</em></span>
                <span v-else class="tr none">No open orders due</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      <div class="card mix">
        <div class="ch">
          <h2>Orders by status</h2>
          <p v-if="summary">{{ plural(summary.total, 'order') }}</p>
        </div>
        <div class="mixbar" aria-hidden="true"><i v-for="row in mix" :key="row.key" class="dot" :class="row.key" :style="{ width: `${row.pct}%`, height: '100%', borderRadius: 0 }"></i></div>
        <button
          v-for="row in mix"
          :key="row.key"
          type="button"
          class="mixrow"
          :class="{ on: store.query.status === row.key }"
          :aria-pressed="store.query.status === row.key"
          @click="store.setStatusFilter(row.key)"
        >
          <span class="dot" :class="row.key"></span><span>{{ row.label }}</span><b>{{ row.count }}</b><span class="pct">{{ row.pct }}%</span>
        </button>
      </div>
    </div>
  </section>
</template>
