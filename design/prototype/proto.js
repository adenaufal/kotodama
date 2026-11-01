/* Kotodama Desktop prototype runtime: icon sprite, prototype bar, scale-to-fit,
   states (data-when / data-unless), overlays (data-overlay / data-open / data-close),
   margin-note alignment, draft counters, range fills. See SCREENS.md. */
(function () {
  "use strict";

  // Lucide icon bodies (24x24, stroke). Use as <svg class="i"><use href="#i-NAME"/></svg>.
  var I = {
    desk: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    cols: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18M15 3v18"/>',
    mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v3"/>',
    hist: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    spark: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/>',
    filter: '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>',
    ext: '<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    insert: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
    retry: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    reply: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    rt: '<path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    views: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
    shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkc: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    trash: '<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6"/>',
    edit: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    userplus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    list: '<path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5" fill="currentColor"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
    keyboard: '<path d="M10 8h.01M12 12h.01M14 8h.01M16 12h.01M18 8h.01M6 8h.01M7 16h10M8 12h.01"/><rect width="20" height="16" x="2" y="4" rx="2"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
    wifioff: '<path d="M12 20h.01M8.5 16.429a5 5 0 0 1 7 0M5 12.859a10 10 0 0 1 5.17-2.69M19 12.859a10 10 0 0 0-2.007-1.523M2 8.82a15 15 0 0 1 4.177-2.643M22 8.82a15 15 0 0 0-11.288-3.764M2 2l20 20"/>',
    logout: '<path d="m16 17 5-5-5-5M21 12H9M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    arrow: '<path d="M5 12h14M12 5l7 7-7 7"/>',
    send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
    pin: '<path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
    book: '<path d="M12 7v14M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
    cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>',
    grip: '<circle cx="9" cy="12" r="1"/><circle cx="9" cy="5" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="15" cy="19" r="1"/>',
    msg: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    trend: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
    quote: '<path d="M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/><path d="M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"/>',
    lang: '<path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6"/>',
    smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
    gif: '<rect width="18" height="14" x="3" y="5" rx="2"/><path d="M10 10H8.5a1.5 1.5 0 0 0 0 3H10v-1.5M13 10v4M16.5 14v-4H19M16.5 12H18.5"/>',
    poll: '<path d="M3 3v18h18"/><path d="M7 16v-3M12 16V8M17 16v-6"/>',
    calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    mappin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    power: '<path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.77.04"/>'
  };

  var LOGO = '<g transform="matrix(1.431871,0,0,1.431871,-221.415936,-186.84062)" fill="currentColor"><path d="M569.5,180.61C577.57,163.68 590.36,148.56 606.72,139.17C602.01,149.78 598.25,161.26 599.02,173.02C600.09,188.37 608.41,201.88 616.67,214.41C628.15,229.05 633.23,248.77 629.74,267.08C627.13,281.52 618.58,294.13 608.25,304.24C604.18,307.79 600.28,311.8 595.21,313.9C598.18,300.45 597.61,285.57 590.5,273.47C581.67,260.77 571.43,248.63 566.19,233.85C560.51,216.55 561.55,197.05 569.5,180.61Z"/><path d="M507.7,213.82C515.94,209.62 524.3,205.48 533.22,202.91C529.01,223.94 527.43,245.99 533.11,266.9C537.33,284.98 546.77,301.4 558.19,315.86C567.03,326.61 576.5,336.83 586.32,346.68C598.5,358.95 610.37,371.77 619.34,386.64C627.71,399.83 632.76,414.85 635.74,430.12C640.64,424.7 643.37,417.56 645.39,410.61C648.57,398.18 647.22,385.18 645.09,372.71C658.63,382.31 670.37,394.28 680.93,407.04C693.04,421.6 702.92,437.9 711.19,454.9C718.87,470.62 723.87,487.49 727.86,504.48C741.04,562.86 729.74,626.18 697.78,676.71C690.13,689.38 680.93,701.05 670.92,711.93C660.36,723.09 649.05,733.67 636.21,742.19C609.96,760.52 579.79,773.5 548.13,778.69C524.9,782.42 501.07,782.38 477.84,778.67C474.28,778.28 470.45,777.53 467.06,779.11C430.74,795.45 394.42,811.79 358.06,828.04C349.09,831.93 340.21,837.88 329.98,836.83C320.33,836.59 311.38,829.8 308.51,820.6C306.23,814.16 307.41,807.16 309.81,800.94C317.55,778.69 325.67,756.57 333.26,734.26C336.83,723.15 341.62,712.42 344.47,701.08C334.46,687.94 324.73,674.47 317.23,659.7C307.62,641.62 300.93,622.1 296.43,602.15C283.57,544.97 294.61,483.09 325.43,433.35C341.51,406.16 363.97,382.87 390.2,365.31C393.81,363 397.37,360.49 401.45,359.08C398.42,373.49 396.8,388.24 396.96,402.98C397.47,413.42 398.41,425.11 405.89,433.15C414.65,442.48 431.97,440.52 438.31,429.38C443.1,421.63 440,412.31 438.3,404.12C433.44,384.01 427.77,363.82 427.58,342.98C427.2,323.39 430.49,303.58 438.42,285.59C444.17,272.45 451.94,260.19 461.24,249.28C474.41,234.79 490.21,222.66 507.7,213.82M470.5,334.95C467.85,352.93 470.83,371.17 475.61,388.54C480.33,406.33 486.85,424.37 484.61,443.08C483.62,457.59 476.57,471.1 466.65,481.52C455.94,492.02 441.07,498.41 426.01,498.26C412.28,498.03 399.31,491.73 388.9,483.08C380.58,476.25 375.5,466.47 371.27,456.78C361.6,469.21 355.64,484.04 350.55,498.81C343.42,520.72 340.53,544.06 342.24,567.04C344.36,590.23 350.37,613.23 361.1,633.96C368.02,646.89 375.97,659.35 385.66,670.4C390.06,675.41 395.19,680.19 397.22,686.75C399.56,692.99 398.3,699.83 396.08,705.91C392.27,716.62 388.77,727.43 385.07,738.18C381.91,746.57 378.89,755.03 376.31,763.62C403.91,751.04 431.63,738.71 459.33,726.35C467.14,722.56 475.87,724.86 483.89,726.54C508.75,731.54 534.64,729.63 559.02,723.03C567.07,720.38 574.96,717.22 582.71,713.78C617.33,697.21 646.42,669.07 663.52,634.64C670.8,619.56 676.78,603.7 679.53,587.13C684.12,562.17 683.46,536.3 677.64,511.61C673.73,495.23 667.84,479.21 658.98,464.84C652.1,478.76 642.54,491.59 629.98,500.88C622.17,506.59 614.06,512.49 604.57,515C605.33,507.64 606.34,500.29 606.8,492.9C608.69,471.31 603.61,449.16 592.31,430.65C575.65,402.84 550.02,382.28 528.94,358.09C518.46,345.82 508.53,332.69 502.54,317.57C498.04,306.18 496.5,293.93 495.37,281.82C481.55,296.15 473.28,315.35 470.5,334.95Z"/></g>';

  var PAGES = [
    ["index.html", "Map"], ["onboarding.html", "Onboarding"], ["desk.html", "Desk"], ["deck.html", "Deck"],
    ["voices.html", "Voices"], ["sent.html", "Sent"], ["settings.html", "Settings"]
  ];
  var W = 1536, H = 864;
  var stage, win, state = "", defaultState = "", openId = "";

  function parse(list) {
    return (list || "").split("|").filter(Boolean).map(function (p) {
      var i = p.indexOf(":");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    });
  }

  function sprite() {
    var s = '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false">';
    s += '<symbol id="logo" viewBox="0 0 1024 1024">' + LOGO + "</symbol>";
    Object.keys(I).forEach(function (k) { s += '<symbol id="i-' + k + '" viewBox="0 0 24 24">' + I[k] + "</symbol>"; });
    document.body.insertAdjacentHTML("afterbegin", s + "</svg>");
  }

  function bar() {
    if (document.body.hasAttribute("data-no-bar")) return;
    var here = location.pathname.split("/").pop() || "index.html";
    var h = '<nav class="pbar" aria-label="Prototype"><b>Kotodama prototype</b>';
    PAGES.forEach(function (p) { h += '<a href="' + p[0] + '"' + (p[0] === here ? ' aria-current="page"' : "") + ">" + p[1] + "</a>"; });
    var states = parse(document.body.dataset.states), ovs = parse(document.body.dataset.overlays);
    if (states.length > 1) {
      h += '<span class="sep"></span><span class="pl">State</span>';
      states.forEach(function (s) { h += '<button type="button" data-set-state="' + s[0] + '">' + s[1] + "</button>"; });
    }
    if (ovs.length) {
      h += '<span class="sep"></span><span class="pl">Open</span>';
      ovs.forEach(function (o) { h += '<button type="button" data-open="' + o[0] + '">' + o[1] + "</button>"; });
    }
    document.body.insertAdjacentHTML("afterbegin", h + "</nav>");
  }

  function syncHash() {
    var p = [];
    if (state && state !== defaultState) p.push("state=" + state);
    if (openId) p.push("open=" + openId);
    try { history.replaceState(null, "", p.length ? "#" + p.join("&") : location.pathname + location.search); } catch (e) { /* file:// quirks */ }
  }

  function readHash() {
    var q = {};
    location.hash.replace(/^#/, "").split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
    return q;
  }

  function setState(s) {
    state = s || defaultState;
    if (win) win.setAttribute("data-state", state);
    document.querySelectorAll("[data-when]").forEach(function (el) {
      el.hidden = el.getAttribute("data-when").split(/\s+/).indexOf(state) < 0;
    });
    document.querySelectorAll("[data-unless]").forEach(function (el) {
      el.hidden = el.getAttribute("data-unless").split(/\s+/).indexOf(state) >= 0;
    });
    document.querySelectorAll("[data-set-state]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-set-state") === state));
    });
    syncHash();
    placeNotes();
  }

  function open(id) {
    openId = id || "";
    document.querySelectorAll("[data-overlay]").forEach(function (o) { o.hidden = o.getAttribute("data-overlay") !== openId; });
    document.querySelectorAll(".pbar [data-open]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-open") === openId));
    });
    syncHash();
    var o = openId && document.querySelector('[data-overlay="' + openId + '"]');
    var f = o && o.querySelector("[autofocus]");
    if (f) f.focus({ preventScroll: true });
  }

  function relTop(el, root) {
    var y = 0;
    while (el && el !== root) { y += el.offsetTop; el = el.offsetParent; }
    return y;
  }

  // Margin notes sit level with what they annotate (data-for -> data-anchor), pushed down on overlap.
  function placeNotes() {
    document.querySelectorAll(".read").forEach(function (read) {
      var notes = read.querySelector(".notes");
      if (!notes || notes.offsetParent === null) return;
      var head = notes.querySelector(".nh");
      var base = relTop(notes, read), floor = head ? head.offsetHeight + 12 : 0;
      notes.querySelectorAll(".note[data-for]").forEach(function (n) {
        if (n.hidden) return;
        var a = read.querySelector('[data-anchor="' + n.getAttribute("data-for") + '"]');
        if (!a || a.offsetParent === null) return;
        var top = Math.max(relTop(a, read) - base, floor);
        n.style.top = top + "px";
        floor = top + n.offsetHeight + 14;
      });
    });
  }

  function counts() {
    document.querySelectorAll(".n[data-count]").forEach(function (n) {
      var src = n.closest(".draft, [data-count-scope]");
      var p = src && src.querySelector("[data-count-src]") || (src && src.querySelector(":scope > p"));
      if (p) n.textContent = p.textContent.trim().length + "/280";
    });
  }

  function fillRange(r) {
    var min = +r.min || 0, max = +r.max || 100;
    r.style.setProperty("--v", ((r.value - min) / (max - min)) * 100 + "%");
  }

  function fit() {
    if (!stage || !win) return;
    var bh = (document.querySelector(".pbar") || { offsetHeight: 0 }).offsetHeight;
    var s = Math.min(1, (innerWidth - 48) / W, (innerHeight - bh - 48) / H);
    s = Math.max(s, 0.3);
    stage.style.width = W * s + "px";
    stage.style.height = H * s + "px";
    win.style.transform = s < 1 ? "scale(" + s + ")" : "";
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    var st = t.closest("[data-set-state]");
    if (st) { setState(st.getAttribute("data-set-state")); return; }
    var op = t.closest("[data-open]");
    if (op) { e.preventDefault(); open(op.getAttribute("data-open")); return; }
    if (t.closest("[data-close]")) { e.preventDefault(); open(""); return; }
    if (t.matches(".overlay")) { open(""); return; }
    var sb = t.closest(".seg button");
    if (sb) sb.parentNode.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", String(b === sb)); });
    var tab = t.closest('[role="tab"]');
    if (tab) tab.parentNode.querySelectorAll('[role="tab"]').forEach(function (b) { b.setAttribute("aria-selected", String(b === tab)); });
    var it = t.closest(".list .item");
    if (it) it.parentNode.querySelectorAll(".item").forEach(function (b) {
      if (b === it) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
    var nav = t.closest("[data-nav]");
    if (nav) {
      var grp = nav.closest("[data-nav-group]") || nav.parentNode;
      grp.querySelectorAll("[data-nav]").forEach(function (b) { if (b === nav) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
      document.querySelectorAll("[data-section]").forEach(function (s) { s.hidden = s.getAttribute("data-section") !== nav.getAttribute("data-nav"); });
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && openId) open("");
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && document.querySelector('[data-overlay="palette"]')) {
      e.preventDefault();
      open("palette");
    }
  });

  document.addEventListener("input", function (e) {
    if (e.target.classList && e.target.classList.contains("range")) fillRange(e.target);
  });

  function init() {
    sprite();
    bar();
    stage = document.querySelector(".stage");
    win = stage && stage.querySelector(".win");
    document.querySelectorAll(".range").forEach(fillRange);
    counts();
    var q = readHash();
    defaultState = (parse(document.body.dataset.states)[0] || [""])[0];
    setState(q.state || defaultState);
    if (q.section) {
      var nav = document.querySelector('[data-nav="' + q.section + '"]');
      if (nav) nav.click();
    }
    open(q.open || "");
    fit();
    addEventListener("resize", fit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { placeNotes(); fit(); });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
