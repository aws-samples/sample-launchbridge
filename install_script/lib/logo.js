// Copyright Amazon.com, Inc. or its affiliates. All Rights Reserved.
// SPDX-License-Identifier: MIT-0
/**
 * The LAUNCHBRIDGE title logo the installer prints first.
 */

import chalk from 'chalk';

const logo = [
    '',
    ' ██╗      █████╗ ██╗   ██╗███╗   ██╗ ██████╗██╗  ██╗██████╗ ██████╗ ██╗██████╗  ██████╗ ███████╗',
    ' ██║     ██╔══██╗██║   ██║████╗  ██║██╔════╝██║  ██║██╔══██╗██╔══██╗██║██╔══██╗██╔════╝ ██╔════╝',
    ' ██║     ███████║██║   ██║██╔██╗ ██║██║     ███████║██████╔╝██████╔╝██║██║  ██║██║  ███╗█████╗  ',
    ' ██║     ██╔══██║██║   ██║██║╚██╗██║██║     ██╔══██║██╔══██╗██╔══██╗██║██║  ██║██║   ██║██╔══╝  ',
    ' ███████╗██║  ██║╚██████╔╝██║ ╚████║╚██████╗██║  ██║██████╔╝██║  ██║██║██████╔╝╚██████╔╝███████╗',
    ' ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═══╝ ╚═════╝╚═╝  ╚═╝╚═════╝ ╚═╝  ╚═╝╚═╝╚═════╝  ╚═════╝ ╚══════╝',
    ' ══════════════════════════════════╡  A G E N T   S K I L L S  ╞════════════════════════════════',
    '',
];

/** Prints the logo, top to bottom from orange to blue. */
export function showLogo() {
    const gradient = [
        '#FF6000',
        '#FF6D00',
        '#FF7A00',
        '#FF8700',
        '#FF9400',
        '#FFA000',
        '#FFAA00',
        '#1394cb',
    ];

    console.log();
    logo.forEach((line, i) => {
        const color = gradient[Math.min(i, gradient.length - 1)];
        console.log(chalk.hex(color)(line));
    });
    console.log('');
}
