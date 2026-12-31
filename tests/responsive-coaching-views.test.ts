import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8');

describe('responsive structural contracts: coach logbook, session reports, nutrition', () => {
  it('coach logbook keeps safe-area sticky footer, 44px touch targets and short-landscape kiosk sizing', () => {
    const floorCss = read('src/components/studio-floor.module.css');
    const logbookCss = read('src/components/coach-logbook.module.css');

    expect(floorCss).toMatch(/\.sessionFoot\s*\{[\s\S]*env\(safe-area-inset-bottom\)/);
    expect(floorCss).toMatch(/\.sessionList summary\s*\{[\s\S]*min-height:\s*44px;/);
    expect(floorCss).toMatch(/@media \(max-height:\s*500px\)[\s\S]*\.kioskCode span/);
    expect(logbookCss).toMatch(/\.memory :global\(\.text-link\)[\s\S]*min-height:\s*44px;/);
    expect(logbookCss).toMatch(/\.entries :global\(\.icon-button\)[\s\S]*width:\s*44px;/);
    expect(logbookCss).toMatch(/\.preview li\s*\{[\s\S]*flex-wrap:\s*wrap;/);
    expect(logbookCss).toMatch(/\.numbers\s*\{[\s\S]*grid-template-columns:\s*repeat\(auto-fit/);
  });

  it('session reports guard against overflow, keep 44px plan actions and collapse picker into a rail on narrow screens', () => {
    const reportsCss = read('src/components/reports.module.css');
    const sessionReportsTsx = read('src/components/session-reports.tsx');

    expect(reportsCss).toMatch(/\.layout\s*\{[\s\S]*minmax\(0,\s*1fr\)/);
    expect(reportsCss).toMatch(
      /@media \(max-width:\s*900px\)[\s\S]*\.pickerList[\s\S]*overflow-x:\s*auto;/,
    );
    expect(reportsCss).not.toMatch(/\.planList button\s*\{[\s\S]*min-height:\s*36px;/);
    expect(reportsCss).toMatch(/\.planList button,[\s\S]*min-height:\s*44px;/);
    expect(reportsCss).toMatch(/\.plan :is\(button,\s*a\):focus-visible[\s\S]*var\(--accent\)/);
    expect(sessionReportsTsx).toContain('className={s.pickerList}');
  });

  it('nutrition module beats legacy .nutrition-week > div specificity and provides responsive entry/form actions', () => {
    const nutritionCss = read('src/components/nutrition-manager.module.css');
    const nutritionTsx = read('src/components/nutrition-manager.tsx');
    const calorieCss = read('src/components/calorie-tracker.module.css');
    const plannerCss = read('src/components/meal-planner.module.css');

    // Legacy next-phase.css has `.nutrition-week > div` (0,1,1) setting 7 columns.
    for (const selector of [
      '.workspace .weekHead',
      '.workspace .kpiGrid',
      '.workspace .metricTabs',
      '.workspace .chartWrap',
      '.workspace .weekGrid',
    ]) {
      expect(nutritionCss).toContain(selector);
    }
    expect(nutritionCss).toContain('.workspace .entryActions');
    expect(nutritionCss).toContain('.workspace .formActions');
    expect(nutritionCss).toMatch(/\.workspace :global\(\.nutrition-stats\)[\s\S]*repeat\(auto-fit/);
    expect(nutritionCss).toMatch(
      /\.workspace :global\(\.nutrition-toolbar\)[\s\S]*repeat\(auto-fit/,
    );
    expect(nutritionTsx).toContain('className={s.entryActions}');
    expect(nutritionTsx).toContain('className={s.formActions}');
    expect(calorieCss).toMatch(
      /@media \(max-width:\s*900px\)[\s\S]*\.meals\s*\{[\s\S]*grid-column:\s*1\s*\/\s*-1;/,
    );
    expect(plannerCss).toMatch(
      /@media \(max-width:\s*520px\)[\s\S]*repeat\(7,\s*minmax\(0,\s*1fr\)\)/,
    );
  });
});
