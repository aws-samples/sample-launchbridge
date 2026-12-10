// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0

import { describe, it, beforeEach, afterEach } from 'vitest';
import assert from 'node:assert';
import {
    displaySummary,
    displayFinalReport,
    displayProgress,
    getExitCode,
    buildLifecycleReport,
    displayLifecycleReport,
} from '../../lib/reporter.js';
import { wrapText } from '../../lib/ui.js';

describe('Reporter Module', () => {
    describe('displaySummary', () => {
        let consoleOutput;
        let originalLog;

        beforeEach(() => {
            consoleOutput = [];
            originalLog = console.log;
            console.log = (...args) => {
                consoleOutput.push(args.join(' '));
            };
        });

        afterEach(() => {
            console.log = originalLog;
        });

        it('should include all five pieces of information', () => {
            const selections = {
                agents: ['kiro', 'claude'],
                scope: 'local',
                method: 'symlink',
                sourcePath: '/path/to/source',
                skills: ['skill-a', 'skill-b'],
            };

            displaySummary(selections);
            const output = consoleOutput.join('\n');

            assert.ok(output.includes('Kiro'), 'Should include Kiro agent');
            assert.ok(
                output.includes('Claude Code'),
                'Should include Claude Code agent'
            );
            assert.ok(
                output.includes('Local') || output.includes('local'),
                'Should include scope'
            );
            assert.ok(
                output.includes('Symlink') || output.includes('symlink'),
                'Should include method'
            );
            assert.ok(
                output.includes('/path/to/source'),
                'Should include source path'
            );
            assert.ok(output.includes('skill-a'), 'Should include first skill');
            assert.ok(
                output.includes('skill-b'),
                'Should include second skill'
            );
        });

        it('should handle single agent selection', () => {
            const selections = {
                agents: ['kiro'],
                scope: 'global',
                method: 'copy',
                sourcePath: '/home/user/repo',
                skills: ['my-skill'],
            };

            displaySummary(selections);
            const output = consoleOutput.join('\n');

            assert.ok(output.includes('Kiro'), 'Should include Kiro');
            assert.ok(
                !output.includes('Claude Code'),
                'Should not include Claude Code'
            );
            assert.ok(
                output.includes('Global') || output.includes('global'),
                'Should include global scope'
            );
            assert.ok(
                output.includes('Copy') || output.includes('copy'),
                'Should include copy method'
            );
        });

        it('lists each skills folder once with the agents that use it', () => {
            displaySummary({
                agents: ['codex', 'pi', 'kiro'],
                scope: 'global',
                method: 'copy',
                sourcePath: '/src',
                skills: ['lb-setup'],
                targets: [
                    { agent: 'codex', path: '/home/u/.agents/skills' },
                    { agent: 'pi', path: '/home/u/.agents/skills' },
                    {
                        agent: 'kiro',
                        path: '/home/u/.kiro/skills',
                        realPath: '/home/u/dotfiles/kiro/skills',
                    },
                ],
            });
            const output = consoleOutput.join('\n');

            assert.ok(output.includes('/home/u/.agents/skills (Codex, Pi)'));
            assert.ok(
                output.includes(
                    '/home/u/.kiro/skills → /home/u/dotfiles/kiro/skills (Kiro)'
                )
            );
            assert.ok(
                output.includes('lb-setup creates .lb_workspace'),
                'A global install says it leaves the repository alone'
            );
        });

        it('does not describe repository setup for a local install', () => {
            displaySummary({
                agents: ['claude'],
                scope: 'local',
                method: 'copy',
                sourcePath: '/src',
                skills: ['lb-setup'],
                targets: [{ agent: 'claude', path: '/repo/.claude/skills' }],
            });
            const output = consoleOutput.join('\n');

            assert.ok(output.includes('/repo/.claude/skills (Claude Code)'));
            assert.ok(!output.includes('lb-setup creates .lb_workspace'));
        });

        it('should handle empty skills array', () => {
            const selections = {
                agents: ['claude'],
                scope: 'local',
                method: 'symlink',
                sourcePath: '/source',
                skills: [],
            };

            displaySummary(selections);
            const output = consoleOutput.join('\n');

            assert.ok(
                output.includes('Claude Code'),
                'Should include Claude Code'
            );
        });

        it('should return a string', () => {
            const selections = {
                agents: ['kiro'],
                scope: 'local',
                method: 'copy',
                sourcePath: '/path',
                skills: ['skill'],
            };

            const result = displaySummary(selections);

            assert.strictEqual(
                typeof result,
                'string',
                'Should return a string'
            );
        });
    });

    describe('displayFinalReport', () => {
        let consoleOutput;
        let originalLog;

        beforeEach(() => {
            consoleOutput = [];
            originalLog = console.log;
            console.log = (...args) => {
                consoleOutput.push(args.join(' '));
            };
        });

        afterEach(() => {
            console.log = originalLog;
        });

        it('should display header and counts', () => {
            const report = {
                successful: [
                    {
                        skillName: 's1',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/p',
                    },
                ],
                failed: [],
                skipped: [],
            };

            displayFinalReport(report);

            const output = consoleOutput.join('\n');
            assert.ok(
                output.includes('Results') || output.includes('1 installed'),
                'Should include results'
            );
        });

        it('should list successful installations', () => {
            const report = {
                successful: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/path/a',
                    },
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: true,
                        targetPath: '/path/b',
                    },
                ],
                failed: [],
                skipped: [],
            };

            displayFinalReport(report);

            const output = consoleOutput.join('\n');
            // New reporter shows a compact count line, not individual skill names for successes
            assert.ok(
                output.includes('2 skills installed'),
                'Should include installed count'
            );
        });

        it('should list failed installations with error messages', () => {
            const report = {
                successful: [],
                failed: [
                    {
                        skillName: 'failed-skill',
                        agent: 'kiro',
                        success: false,
                        error: 'Permission denied',
                        targetPath: '/path',
                    },
                ],
                skipped: [],
            };

            displayFinalReport(report);

            const output = consoleOutput.join('\n');
            assert.ok(
                output.includes('failed-skill'),
                'Should include failed skill name'
            );
            assert.ok(
                output.includes('Permission denied'),
                'Should include error message'
            );
        });

        it('should list skipped installations', () => {
            const report = {
                successful: [],
                failed: [],
                skipped: [
                    {
                        skillName: 'skipped-skill',
                        agent: 'claude',
                        success: false,
                        targetPath: '/path',
                    },
                ],
            };

            displayFinalReport(report);

            const output = consoleOutput.join('\n');
            assert.ok(
                output.includes('skipped-skill'),
                'Should include skipped skill name'
            );
        });

        it('should correctly categorize all results', () => {
            const report = {
                successful: [
                    {
                        skillName: 'success-1',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/p1',
                    },
                ],
                failed: [
                    {
                        skillName: 'fail-1',
                        agent: 'claude',
                        success: false,
                        error: 'Error',
                        targetPath: '/p2',
                    },
                ],
                skipped: [
                    {
                        skillName: 'skip-1',
                        agent: 'kiro',
                        success: false,
                        targetPath: '/p3',
                    },
                ],
            };

            displayFinalReport(report);

            const output = consoleOutput.join('\n');
            // Failures and skips are listed individually; successes show as a count
            assert.ok(
                output.includes('1 skills installed'),
                'Should include installed count'
            );
            assert.ok(output.includes('fail-1'), 'Should include failed skill');
            assert.ok(
                output.includes('skip-1'),
                'Should include skipped skill'
            );
        });
    });

    describe('displayProgress', () => {
        let consoleOutput;
        let originalLog;

        beforeEach(() => {
            consoleOutput = [];
            originalLog = console.log;
            console.log = (...args) => {
                consoleOutput.push(args.join(' '));
            };
        });

        afterEach(() => {
            console.log = originalLog;
        });

        it('should display skill name and agent', () => {
            displayProgress('my-skill', 'kiro', 'success');

            const output = consoleOutput.join('\n');
            assert.ok(output.includes('my-skill'), 'Should include skill name');
            assert.ok(output.includes('kiro'), 'Should include agent');
        });

        it('should display status', () => {
            displayProgress('skill', 'claude', 'installing');

            const output = consoleOutput.join('\n');
            // 'installing' status renders as a dim dot line, not the word itself
            assert.ok(output.includes('skill'), 'Should include skill name');
        });
    });

    describe('getExitCode', () => {
        it('should return 0 when all installations are successful', () => {
            const report = {
                successful: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/path/a',
                    },
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: true,
                        targetPath: '/path/b',
                    },
                ],
                failed: [],
                skipped: [],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                0,
                'Should return 0 for all successful installations'
            );
        });

        it('should return 1 when any installation failed', () => {
            const report = {
                successful: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/path/a',
                    },
                ],
                failed: [
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: false,
                        error: 'Permission denied',
                        targetPath: '/path/b',
                    },
                ],
                skipped: [],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                1,
                'Should return 1 when any installation failed'
            );
        });

        it('should return 0 when installations are skipped but none failed', () => {
            const report = {
                successful: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: true,
                        targetPath: '/path/a',
                    },
                ],
                failed: [],
                skipped: [
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: false,
                        targetPath: '/path/b',
                    },
                ],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                0,
                'Should return 0 when only skipped (no failures)'
            );
        });

        it('should return 0 when all installations are skipped', () => {
            const report = {
                successful: [],
                failed: [],
                skipped: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: false,
                        targetPath: '/path/a',
                    },
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: false,
                        targetPath: '/path/b',
                    },
                ],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                0,
                'Should return 0 when all are skipped (no failures)'
            );
        });

        it('should return 1 when all installations failed', () => {
            const report = {
                successful: [],
                failed: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: false,
                        error: 'Error 1',
                        targetPath: '/path/a',
                    },
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: false,
                        error: 'Error 2',
                        targetPath: '/path/b',
                    },
                ],
                skipped: [],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                1,
                'Should return 1 when all installations failed'
            );
        });

        it('should return 0 for empty report', () => {
            const report = {
                successful: [],
                failed: [],
                skipped: [],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                0,
                'Should return 0 for empty report (no failures)'
            );
        });

        it('should return 1 when there are failures even with skipped', () => {
            const report = {
                successful: [],
                failed: [
                    {
                        skillName: 'skill-a',
                        agent: 'kiro',
                        success: false,
                        error: 'Error',
                        targetPath: '/path/a',
                    },
                ],
                skipped: [
                    {
                        skillName: 'skill-b',
                        agent: 'claude',
                        success: false,
                        targetPath: '/path/b',
                    },
                ],
            };

            const exitCode = getExitCode(report);

            assert.strictEqual(
                exitCode,
                1,
                'Should return 1 when there are failures regardless of skipped'
            );
        });
    });

    describe('buildLifecycleReport', () => {
        let consoleOutput;
        let originalLog;

        beforeEach(() => {
            consoleOutput = [];
            originalLog = console.log;
            console.log = (...args) => {
                consoleOutput.push(args.join(' '));
            };
        });

        afterEach(() => {
            console.log = originalLog;
        });

        const decision = {
            scenario: 'incremental_update',
            skillsToInstall: [],
            skillsToReset: [],
            skillsToRemove: ['testing-framework', 'ai-domain-research'],
            skillsUnchanged: ['lb-setup'],
            resetVenvSetup: false,
            resetMcpSetup: false,
            resetAgentsMerge: false,
        };
        const nothing = { successful: [], failed: [], skipped: [] };

        it('counts the folders the run removed, not the skills deselected', () => {
            const kept = buildLifecycleReport(nothing, decision, {
                removed: [],
            });
            assert.deepStrictEqual(kept.removed, []);
            displayLifecycleReport(kept);
            assert.ok(
                !consoleOutput.join('\n').includes('removed'),
                'Nothing was removed'
            );

            consoleOutput = [];
            const removed = buildLifecycleReport(nothing, decision, {
                removed: ['testing-framework', 'testing-framework'],
            });
            displayLifecycleReport(removed);
            assert.ok(consoleOutput.join('\n').includes('2 removed'));
        });

        it('falls back to the skills the decision removes', () => {
            assert.deepStrictEqual(
                buildLifecycleReport(nothing, decision).removed,
                ['testing-framework', 'ai-domain-research']
            );
        });
    });

    describe('the lb-setup next step', () => {
        let consoleOutput;
        let originalLog;
        let originalColumns;

        beforeEach(() => {
            consoleOutput = [];
            originalLog = console.log;
            console.log = (...args) => {
                consoleOutput.push(args.join(' '));
            };
            originalColumns = Object.getOwnPropertyDescriptor(
                process.stdout,
                'columns'
            );
        });

        afterEach(() => {
            console.log = originalLog;
            if (originalColumns) {
                Object.defineProperty(
                    process.stdout,
                    'columns',
                    originalColumns
                );
            } else {
                delete process.stdout.columns;
            }
        });

        const report = (scope, extra = {}) => ({
            scenario: 'fresh_install',
            scope,
            installed: ['lb-setup', 'indexing-and-qa'],
            updated: [],
            removed: [],
            unchanged: [],
            failed: [],
            warnings: ['a warning printed before the next step'],
            needsLbSetup: true,
            resetReasons: [],
            ...extra,
        });

        // The rows of the box, from its top border (with the NEXT STEP
        // badge, hanging off the rail) to its bottom border.
        const panel = () => {
            const top = consoleOutput.findIndex((l) => l.includes('NEXT STEP'));
            const bottom = consoleOutput.findIndex(
                (l, i) => i > top && l.startsWith('├')
            );
            assert.ok(top >= 0 && bottom > top, 'prints a box');
            return consoleOutput.slice(top, bottom + 1);
        };

        it('ends a global install with a box saying to run lb-setup in each repository', () => {
            displayLifecycleReport(report('global'));
            const rows = panel();
            const text = rows.join('\n');
            assert.ok(text.includes('NEXT STEP'));
            assert.ok(text.includes('Run lb-setup in each repository'));
            assert.ok(text.includes('1. Open your agent in a repository.'));
            assert.ok(text.includes('2. Run the skill "lb-setup"'));
            assert.ok(text.includes('installed globally'));
            const after = consoleOutput.slice(
                consoleOutput.indexOf(rows.at(-1)) + 1
            );
            assert.ok(
                after.every((l) => ['', '│'].includes(l.trim())),
                'nothing but the rail follows the box'
            );
            assert.ok(
                consoleOutput.findIndex((l) => l.includes('a warning')) <
                    consoleOutput.indexOf(rows[0]),
                'warnings come before the box'
            );
        });

        it('ends a local install with a box saying to run lb-setup in this project', () => {
            displayLifecycleReport(report('local'));
            const text = panel().join('\n');
            assert.ok(text.includes('Run lb-setup in this project'));
            assert.ok(text.includes('1. Open your agent in this project.'));
            assert.ok(!text.includes('installed globally'));
        });

        it('ends an update with the box too, before the closing divider', () => {
            displayLifecycleReport(
                report('global', { scenario: 'incremental_update' })
            );
            assert.ok(panel().join('\n').includes('NEXT STEP'));
        });

        it('shows no box when lb-setup has nothing to do', () => {
            displayLifecycleReport(report('global', { needsLbSetup: false }));
            assert.ok(!consoleOutput.join('\n').includes('NEXT STEP'));
        });

        for (const columns of [120, 76, 50, 20]) {
            it(`keeps every row of the box the same width in ${columns} columns`, () => {
                Object.defineProperty(process.stdout, 'columns', {
                    value: columns,
                    configurable: true,
                });
                displayLifecycleReport(report('global'));
                const rows = panel();
                const width = Math.max(40, Math.min(76, columns));
                for (const row of rows) {
                    assert.strictEqual([...row].length, width, row);
                }
                const words = rows.join(' ').replace(/[│╮╯├─◇]/g, ' ');
                assert.ok(
                    words
                        .replace(/\s+/g, ' ')
                        .includes('ask the agent to "set up LaunchBridge"'),
                    'wrapping keeps every word'
                );
            });
        }
    });

    describe('wrapText', () => {
        it('wraps at spaces, and continues a numbered line under its text', () => {
            assert.deepStrictEqual(
                wrapText('2. Run the skill "lb-setup" now', 20),
                ['2. Run the skill', '   "lb-setup" now']
            );
            assert.deepStrictEqual(wrapText('one two three', 7), [
                'one two',
                'three',
            ]);
            assert.deepStrictEqual(wrapText('', 10), ['']);
            assert.deepStrictEqual(wrapText('averyveryverylongword x', 5), [
                'averyveryverylongword',
                'x',
            ]);
        });
    });
});
