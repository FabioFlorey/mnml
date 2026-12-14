/* Lucide icon subset.
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
"use strict";
/** Shared writing surfaces and local actions for a single editor. */
const Writing=(()=>{
 const icons={"ArrowLeft":[["path",{"d":"m12 19-7-7 7-7"}],["path",{"d":"M19 12H5"}]],"Circle":[["circle",{"cx":"12","cy":"12","r":"10"}]],"CircleDot":[["circle",{"cx":"12","cy":"12","r":"10"}],["circle",{"cx":"12","cy":"12","r":"1"}]],"LoaderCircle":[["path",{"d":"M21 12a9 9 0 1 1-6.219-8.56"}]],"CircleAlert":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"Ellipsis":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}]],"Settings":[["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"Plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"GripVertical":[["circle",{"cx":"9","cy":"12","r":"1"}],["circle",{"cx":"9","cy":"5","r":"1"}],["circle",{"cx":"9","cy":"19","r":"1"}],["circle",{"cx":"15","cy":"12","r":"1"}],["circle",{"cx":"15","cy":"5","r":"1"}],["circle",{"cx":"15","cy":"19","r":"1"}]],"Undo2":[["path",{"d":"M9 14 4 9l5-5"}],["path",{"d":"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],"Redo2":[["path",{"d":"m15 14 5-5-5-5"}],["path",{"d":"M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13"}]],"KeyboardOff":[["path",{"d":"M 20 4 A2 2 0 0 1 22 6"}],["path",{"d":"M 22 6 L 22 16.41"}],["path",{"d":"M 7 16 L 16 16"}],["path",{"d":"M 9.69 4 L 20 4"}],["path",{"d":"M14 8h.01"}],["path",{"d":"M18 8h.01"}],["path",{"d":"m2 2 20 20"}],["path",{"d":"M20 20H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2"}],["path",{"d":"M6 8h.01"}],["path",{"d":"M8 12h.01"}]],"Bold":[["path",{"d":"M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"}]],"Italic":[["line",{"x1":"19","x2":"10","y1":"4","y2":"4"}],["line",{"x1":"14","x2":"5","y1":"20","y2":"20"}],["line",{"x1":"15","x2":"9","y1":"4","y2":"20"}]],"Underline":[["path",{"d":"M6 4v6a6 6 0 0 0 12 0V4"}],["line",{"x1":"4","x2":"20","y1":"20","y2":"20"}]],"Strikethrough":[["path",{"d":"M16 4H9a3 3 0 0 0-2.83 4"}],["path",{"d":"M14 12a4 4 0 0 1 0 8H6"}],["line",{"x1":"4","x2":"20","y1":"12","y2":"12"}]],"Highlighter":[["path",{"d":"m9 11-6 6v3h9l3-3"}],["path",{"d":"m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"}]],"Code":[["path",{"d":"m16 18 6-6-6-6"}],["path",{"d":"m8 6-6 6 6 6"}]],"Link":[["path",{"d":"M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"}],["path",{"d":"M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"}]],"RemoveFormatting":[["path",{"d":"M4 7V4h16v3"}],["path",{"d":"M5 20h6"}],["path",{"d":"M13 4 8 20"}],["path",{"d":"m15 15 5 5"}],["path",{"d":"m20 15-5 5"}]],"Repeat2":[["path",{"d":"m2 9 3-3 3 3"}],["path",{"d":"M13 18H7a2 2 0 0 1-2-2V6"}],["path",{"d":"m22 15-3 3-3-3"}],["path",{"d":"M11 6h6a2 2 0 0 1 2 2v10"}]],"ListTree":[["path",{"d":"M8 5h13"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 19h8"}],["path",{"d":"M3 10a2 2 0 0 0 2 2h3"}],["path",{"d":"M3 5v12a2 2 0 0 0 2 2h3"}]],"Move":[["path",{"d":"M12 2v20"}],["path",{"d":"m15 19-3 3-3-3"}],["path",{"d":"m19 9 3 3-3 3"}],["path",{"d":"M2 12h20"}],["path",{"d":"m5 9-3 3 3 3"}],["path",{"d":"m9 5 3-3 3 3"}]],"FolderInput":[["path",{"d":"M2 9V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-1"}],["path",{"d":"M2 13h10"}],["path",{"d":"m9 16 3-3-3-3"}]],"CopyPlus":[["line",{"x1":"15","x2":"15","y1":"12","y2":"18"}],["line",{"x1":"12","x2":"18","y1":"15","y2":"15"}],["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"}]],"Group":[["path",{"d":"M3 7V5c0-1.1.9-2 2-2h2"}],["path",{"d":"M17 3h2c1.1 0 2 .9 2 2v2"}],["path",{"d":"M21 17v2c0 1.1-.9 2-2 2h-2"}],["path",{"d":"M7 21H5c-1.1 0-2-.9-2-2v-2"}],["rect",{"width":"7","height":"5","x":"7","y":"7","rx":"1"}],["rect",{"width":"7","height":"5","x":"10","y":"12","rx":"1"}]],"Ungroup":[["rect",{"width":"8","height":"6","x":"5","y":"4","rx":"1"}],["rect",{"width":"8","height":"6","x":"11","y":"14","rx":"1"}]],"Trash2":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"ArrowUpToLine":[["path",{"d":"M5 3h14"}],["path",{"d":"m18 13-6-6-6 6"}],["path",{"d":"M12 7v14"}]],"ArrowDownFromLine":[["path",{"d":"M19 3H5"}],["path",{"d":"M12 21V7"}],["path",{"d":"m6 15 6 6 6-6"}]],"PanelRightOpen":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M15 3v18"}],["path",{"d":"m10 15-3-3 3-3"}]],"CornerDownLeft":[["path",{"d":"M20 4v7a4 4 0 0 1-4 4H4"}],["path",{"d":"m9 10-5 5 5 5"}]],"LogOut":[["path",{"d":"m16 17 5-5-5-5"}],["path",{"d":"M21 12H9"}],["path",{"d":"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"}]],"Expand":[["path",{"d":"m15 15 6 6"}],["path",{"d":"m15 9 6-6"}],["path",{"d":"M21 16v5h-5"}],["path",{"d":"M21 8V3h-5"}],["path",{"d":"M3 16v5h5"}],["path",{"d":"m3 21 6-6"}],["path",{"d":"M3 8V3h5"}],["path",{"d":"M9 9 3 3"}]],"Shrink":[["path",{"d":"m15 15 6 6m-6-6v4.8m0-4.8h4.8"}],["path",{"d":"M9 19.8V15m0 0H4.2M9 15l-6 6"}],["path",{"d":"M15 4.2V9m0 0h4.8M15 9l6-6"}],["path",{"d":"M9 4.2V9m0 0H4.2M9 9 3 3"}]],"Scissors":[["circle",{"cx":"6","cy":"6","r":"3"}],["path",{"d":"M8.12 8.12 12 12"}],["path",{"d":"M20 4 8.12 15.88"}],["circle",{"cx":"6","cy":"18","r":"3"}],["path",{"d":"M14.8 14.8 20 20"}]],"Copy":[["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"}]],"ClipboardPaste":[["path",{"d":"M11 14h10"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v1.344"}],["path",{"d":"m17 18 4-4-4-4"}],["path",{"d":"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113"}],["rect",{"x":"8","y":"2","width":"8","height":"4","rx":"1"}]],"ClipboardType":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M9 12v-1h6v1"}],["path",{"d":"M11 17h2"}],["path",{"d":"M12 11v6"}]],"ClipboardList":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M12 11h4"}],["path",{"d":"M12 16h4"}],["path",{"d":"M8 11h.01"}],["path",{"d":"M8 16h.01"}]],"Import":[["path",{"d":"M12 3v12"}],["path",{"d":"m8 11 4 4 4-4"}],["path",{"d":"M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"}]],"Share2":[["circle",{"cx":"18","cy":"5","r":"3"}],["circle",{"cx":"6","cy":"12","r":"3"}],["circle",{"cx":"18","cy":"19","r":"3"}],["line",{"x1":"8.59","x2":"15.42","y1":"13.51","y2":"17.49"}],["line",{"x1":"15.41","x2":"8.59","y1":"6.51","y2":"10.49"}]],"Download":[["path",{"d":"M12 15V3"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}]],"PenLine":[["path",{"d":"M13 21h8"}],["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}]],"Phone":[["path",{"d":"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"}]],"MessageSquare":[["path",{"d":"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"}]],"Mail":[["path",{"d":"m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7"}],["rect",{"x":"2","y":"4","width":"20","height":"16","rx":"2"}]],"Map":[["path",{"d":"M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"}],["path",{"d":"M15 5.764v15"}],["path",{"d":"M9 3.236v15"}]],"AppWindow":[["rect",{"x":"2","y":"4","width":"20","height":"16","rx":"2"}],["path",{"d":"M10 4v4"}],["path",{"d":"M2 8h20"}],["path",{"d":"M6 4v4"}]],"ExternalLink":[["path",{"d":"M15 3h6v6"}],["path",{"d":"M10 14 21 3"}],["path",{"d":"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"}]],"Unlink":[["path",{"d":"m18.84 12.25 1.72-1.71h-.02a5.004 5.004 0 0 0-.12-7.07 5.006 5.006 0 0 0-6.95 0l-1.72 1.71"}],["path",{"d":"m5.17 11.75-1.71 1.71a5.004 5.004 0 0 0 .12 7.07 5.006 5.006 0 0 0 6.95 0l1.71-1.71"}],["line",{"x1":"8","x2":"8","y1":"2","y2":"5"}],["line",{"x1":"2","x2":"5","y1":"8","y2":"8"}],["line",{"x1":"16","x2":"16","y1":"19","y2":"22"}],["line",{"x1":"19","x2":"22","y1":"16","y2":"16"}]],"Search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"ChevronUp":[["path",{"d":"m18 15-6-6-6 6"}]],"ChevronDown":[["path",{"d":"m6 9 6 6 6-6"}]],"Replace":[["path",{"d":"M14 4a1 1 0 0 1 1-1"}],["path",{"d":"M15 10a1 1 0 0 1-1-1"}],["path",{"d":"M21 4a1 1 0 0 0-1-1"}],["path",{"d":"M21 9a1 1 0 0 1-1 1"}],["path",{"d":"m3 7 3 3 3-3"}],["path",{"d":"M6 10V5a2 2 0 0 1 2-2h2"}],["rect",{"x":"3","y":"14","width":"7","height":"7","rx":"1"}]],"ReplaceAll":[["path",{"d":"M14 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"}],["path",{"d":"M14 4a1 1 0 0 1 1-1"}],["path",{"d":"M15 10a1 1 0 0 1-1-1"}],["path",{"d":"M19 14a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1"}],["path",{"d":"M21 4a1 1 0 0 0-1-1"}],["path",{"d":"M21 9a1 1 0 0 1-1 1"}],["path",{"d":"m3 7 3 3 3-3"}],["path",{"d":"M6 10V5a2 2 0 0 1 2-2h2"}],["rect",{"x":"3","y":"14","width":"7","height":"7","rx":"1"}]],"History":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}],["path",{"d":"M12 7v5l4 2"}]],"GitCompare":[["circle",{"cx":"18","cy":"18","r":"3"}],["circle",{"cx":"6","cy":"6","r":"3"}],["path",{"d":"M13 6h3a2 2 0 0 1 2 2v7"}],["path",{"d":"M11 18H8a2 2 0 0 1-2-2V9"}]],"RotateCcw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"Check":[["path",{"d":"M20 6 9 17l-5-5"}]],"RefreshCw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"TriangleAlert":[["path",{"d":"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"}],["path",{"d":"M12 9v4"}],["path",{"d":"M12 17h.01"}]],"LifeBuoy":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m4.93 4.93 4.24 4.24"}],["path",{"d":"m14.83 9.17 4.24-4.24"}],["path",{"d":"m14.83 14.83 4.24 4.24"}],["path",{"d":"m9.17 14.83-4.24 4.24"}],["circle",{"cx":"12","cy":"12","r":"4"}]],"Crosshair":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"22","x2":"18","y1":"12","y2":"12"}],["line",{"x1":"6","x2":"2","y1":"12","y2":"12"}],["line",{"x1":"12","x2":"12","y1":"6","y2":"2"}],["line",{"x1":"12","x2":"12","y1":"22","y2":"18"}]],"FilePlus2":[["path",{"d":"M11.35 22H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v5.35"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M14 19h6"}],["path",{"d":"M17 16v6"}]],"ListEnd":[["path",{"d":"M16 5H3"}],["path",{"d":"M16 12H3"}],["path",{"d":"M9 19H3"}],["path",{"d":"m16 16-3 3 3 3"}],["path",{"d":"M21 5v12a2 2 0 0 1-2 2h-6"}]],"Heading":[["path",{"d":"M6 12h12"}],["path",{"d":"M6 20V4"}],["path",{"d":"M18 20V4"}]],"AudioLines":[["path",{"d":"M2 10v3"}],["path",{"d":"M6 6v11"}],["path",{"d":"M10 3v18"}],["path",{"d":"M14 8v7"}],["path",{"d":"M18 5v13"}],["path",{"d":"M22 10v3"}]],"Camera":[["path",{"d":"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z"}],["circle",{"cx":"12","cy":"13","r":"3"}]],"Scan":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}]],"BookOpen":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"ZoomIn":[["circle",{"cx":"11","cy":"11","r":"8"}],["line",{"x1":"21","x2":"16.65","y1":"21","y2":"16.65"}],["line",{"x1":"11","x2":"11","y1":"8","y2":"14"}],["line",{"x1":"8","x2":"14","y1":"11","y2":"11"}]],"ZoomOut":[["circle",{"cx":"11","cy":"11","r":"8"}],["line",{"x1":"21","x2":"16.65","y1":"21","y2":"16.65"}],["line",{"x1":"8","x2":"14","y1":"11","y2":"11"}]],"Maximize":[["path",{"d":"M8 3H5a2 2 0 0 0-2 2v3"}],["path",{"d":"M21 8V5a2 2 0 0 0-2-2h-3"}],["path",{"d":"M3 16v3a2 2 0 0 0 2 2h3"}],["path",{"d":"M16 21h3a2 2 0 0 0 2-2v-3"}]],"Minimize":[["path",{"d":"M8 3v3a2 2 0 0 1-2 2H3"}],["path",{"d":"M21 8h-3a2 2 0 0 1-2-2V3"}],["path",{"d":"M3 16h3a2 2 0 0 1 2 2v3"}],["path",{"d":"M16 21v-3a2 2 0 0 1 2-2h3"}]],"Palette":[["path",{"d":"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"}],["circle",{"cx":"13.5","cy":"6.5","r":".5","fill":"currentColor"}],["circle",{"cx":"17.5","cy":"10.5","r":".5","fill":"currentColor"}],["circle",{"cx":"6.5","cy":"12.5","r":".5","fill":"currentColor"}],["circle",{"cx":"8.5","cy":"7.5","r":".5","fill":"currentColor"}]],"Accessibility":[["circle",{"cx":"16","cy":"4","r":"1"}],["path",{"d":"m18 19 1-7-6 1"}],["path",{"d":"m5 8 3-3 5.5 3-2.36 3.5"}],["path",{"d":"M4.24 14.5a5 5 0 0 0 6.88 6"}],["path",{"d":"M13.76 17.5a5 5 0 0 0-6.88-6"}]],"EyeOff":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"TextCursorInput":[["path",{"d":"M12 20h-1a2 2 0 0 1-2-2 2 2 0 0 1-2 2H6"}],["path",{"d":"M13 8h7a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-7"}],["path",{"d":"M5 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h1"}],["path",{"d":"M6 4h1a2 2 0 0 1 2 2 2 2 0 0 1 2-2h1"}],["path",{"d":"M9 6v12"}]],"Bookmark":[["path",{"d":"M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"}]],"Eye":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"Snowflake":[["path",{"d":"m10 20-1.25-2.5L6 18"}],["path",{"d":"M10 4 8.75 6.5 6 6"}],["path",{"d":"m14 20 1.25-2.5L18 18"}],["path",{"d":"m14 4 1.25 2.5L18 6"}],["path",{"d":"m17 21-3-6h-4"}],["path",{"d":"m17 3-3 6 1.5 3"}],["path",{"d":"M2 12h6.5L10 9"}],["path",{"d":"m20 10-1.5 2 1.5 2"}],["path",{"d":"M22 12h-6.5L14 15"}],["path",{"d":"m4 10 1.5 2L4 14"}],["path",{"d":"m7 21 3-6-1.5-3"}],["path",{"d":"m7 3 3 6h4"}]],"Waypoints":[["path",{"d":"m10.586 5.414-5.172 5.172"}],["path",{"d":"m18.586 13.414-5.172 5.172"}],["path",{"d":"M6 12h12"}],["circle",{"cx":"12","cy":"20","r":"2"}],["circle",{"cx":"12","cy":"4","r":"2"}],["circle",{"cx":"20","cy":"12","r":"2"}],["circle",{"cx":"4","cy":"12","r":"2"}]],"Pilcrow":[["path",{"d":"M13 4v16"}],["path",{"d":"M17 4v16"}],["path",{"d":"M19 4H9.5a4.5 4.5 0 0 0 0 9H13"}]],"Split":[["path",{"d":"M16 3h5v5"}],["path",{"d":"M8 3H3v5"}],["path",{"d":"M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3"}],["path",{"d":"m15 9 6-6"}]],"Merge":[["path",{"d":"m8 6 4-4 4 4"}],["path",{"d":"M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22"}],["path",{"d":"m20 22-5-5"}]],"TextQuote":[["path",{"d":"M17 5H3"}],["path",{"d":"M21 12H8"}],["path",{"d":"M21 19H8"}],["path",{"d":"M3 12v7"}]],"Heading1":[["path",{"d":"M4 12h8"}],["path",{"d":"M4 18V6"}],["path",{"d":"M12 18V6"}],["path",{"d":"m17 12 3-2v8"}]],"PanelTop":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}]],"ChevronsDownUp":[["path",{"d":"m7 20 5-5 5 5"}],["path",{"d":"m7 4 5 5 5-5"}]],"Heading2":[["path",{"d":"M4 12h8"}],["path",{"d":"M4 18V6"}],["path",{"d":"M12 18V6"}],["path",{"d":"M21 18h-4c0-4 4-3 4-6 0-1.5-2-2.5-4-1"}]],"ArrowUpFromLine":[["path",{"d":"m18 9-6-6-6 6"}],["path",{"d":"M12 3v14"}],["path",{"d":"M5 21h14"}]],"ArrowDownToLine":[["path",{"d":"M12 17V3"}],["path",{"d":"m6 11 6 6 6-6"}],["path",{"d":"M19 21H5"}]],"PanelTopClose":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"m9 16 3-3 3 3"}]],"Heading3":[["path",{"d":"M4 12h8"}],["path",{"d":"M4 18V6"}],["path",{"d":"M12 18V6"}],["path",{"d":"M17.5 10.5c1.7-1 3.5 0 3.5 1.5a2 2 0 0 1-2 2"}],["path",{"d":"M17 17.5c2 1.5 4 .3 4-1.5a2 2 0 0 0-2-2"}]],"CornerDownRight":[["path",{"d":"m15 10 5 5-5 5"}],["path",{"d":"M4 4v7a4 4 0 0 0 4 4h12"}]],"Tag":[["path",{"d":"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"}],["circle",{"cx":"7.5","cy":"7.5","r":".5","fill":"currentColor"}]],"Quote":[["path",{"d":"M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"}],["path",{"d":"M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z"}]],"CodeXml":[["path",{"d":"m18 16 4-4-4-4"}],["path",{"d":"m6 8-4 4 4 4"}],["path",{"d":"m14.5 4-5 16"}]],"IndentIncrease":[["path",{"d":"M21 5H11"}],["path",{"d":"M21 12H11"}],["path",{"d":"M21 19H11"}],["path",{"d":"m3 8 4 4-4 4"}]],"IndentDecrease":[["path",{"d":"M21 5H11"}],["path",{"d":"M21 12H11"}],["path",{"d":"M21 19H11"}],["path",{"d":"m7 8-4 4 4 4"}]],"WrapText":[["path",{"d":"m16 16-3 3 3 3"}],["path",{"d":"M3 12h14.5a1 1 0 0 1 0 7H13"}],["path",{"d":"M3 19h6"}],["path",{"d":"M3 5h18"}]],"Braces":[["path",{"d":"M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"}],["path",{"d":"M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"}]],"Minus":[["path",{"d":"M5 12h14"}]],"List":[["path",{"d":"M3 5h.01"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M3 19h.01"}],["path",{"d":"M8 5h13"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 19h13"}]],"ListMinus":[["path",{"d":"M16 5H3"}],["path",{"d":"M11 12H3"}],["path",{"d":"M16 19H3"}],["path",{"d":"M21 12h-6"}]],"ListOrdered":[["path",{"d":"M11 5h10"}],["path",{"d":"M11 12h10"}],["path",{"d":"M11 19h10"}],["path",{"d":"M4 4h1v5"}],["path",{"d":"M4 9h2"}],["path",{"d":"M6.5 20H3.4c0-1 2.6-1.925 2.6-3.5a1.5 1.5 0 0 0-2.6-1.02"}]],"ListRestart":[["path",{"d":"M21 5H3"}],["path",{"d":"M7 12H3"}],["path",{"d":"M7 19H3"}],["path",{"d":"M12 18a5 5 0 0 0 9-3 4.5 4.5 0 0 0-4.5-4.5c-1.33 0-2.54.54-3.41 1.41L11 14"}],["path",{"d":"M11 10v4h4"}]],"Paperclip":[["path",{"d":"m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"}]],"ListChecks":[["path",{"d":"M13 5h8"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 19h8"}],["path",{"d":"m3 17 2 2 4-4"}],["path",{"d":"m3 7 2 2 4-4"}]],"SquareCheck":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"m9 12 2 2 4-4"}]],"SquareDashed":[["path",{"d":"M5 3a2 2 0 0 0-2 2"}],["path",{"d":"M19 3a2 2 0 0 1 2 2"}],["path",{"d":"M21 19a2 2 0 0 1-2 2"}],["path",{"d":"M5 21a2 2 0 0 1-2-2"}],["path",{"d":"M9 3h1"}],["path",{"d":"M9 21h1"}],["path",{"d":"M14 3h1"}],["path",{"d":"M14 21h1"}],["path",{"d":"M3 9v1"}],["path",{"d":"M21 9v1"}],["path",{"d":"M3 14v1"}],["path",{"d":"M21 14v1"}]],"ListCheck":[["path",{"d":"M16 5H3"}],["path",{"d":"M16 12H3"}],["path",{"d":"M11 19H3"}],["path",{"d":"m15 18 2 2 4-4"}]],"ClipboardPlus":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M9 14h6"}],["path",{"d":"M12 17v-6"}]],"ChevronRight":[["path",{"d":"m9 18 6-6-6-6"}]],"FolderOpen":[["path",{"d":"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"}]],"UnfoldVertical":[["path",{"d":"M12 22v-6"}],["path",{"d":"M12 8V2"}],["path",{"d":"M4 12H2"}],["path",{"d":"M10 12H8"}],["path",{"d":"M16 12h-2"}],["path",{"d":"M22 12h-2"}],["path",{"d":"m15 19-3 3-3-3"}],["path",{"d":"m15 5-3-3-3 3"}]],"Columns2":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M12 3v18"}]],"Columns3":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}],["path",{"d":"M15 3v18"}]],"BetweenVerticalStart":[["rect",{"width":"7","height":"13","x":"3","y":"8","rx":"1"}],["path",{"d":"m15 2-3 3-3-3"}],["rect",{"width":"7","height":"13","x":"14","y":"8","rx":"1"}]],"MoveHorizontal":[["path",{"d":"m18 8 4 4-4 4"}],["path",{"d":"M2 12h20"}],["path",{"d":"m6 8-4 4 4 4"}]],"AlignHorizontalSpaceAround":[["rect",{"width":"6","height":"10","x":"9","y":"7","rx":"2"}],["path",{"d":"M4 22V2"}],["path",{"d":"M20 22V2"}]],"Rows3":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M21 9H3"}],["path",{"d":"M21 15H3"}]],"AlignVerticalJustifyCenter":[["rect",{"width":"14","height":"6","x":"5","y":"16","rx":"2"}],["rect",{"width":"10","height":"6","x":"7","y":"2","rx":"2"}],["path",{"d":"M2 12h20"}]],"Table":[["path",{"d":"M12 3v18"}],["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}]],"Grid3X3":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M3 15h18"}],["path",{"d":"M9 3v18"}],["path",{"d":"M15 3v18"}]],"BetweenHorizontalStart":[["rect",{"width":"13","height":"7","x":"8","y":"3","rx":"1"}],["path",{"d":"m2 9 3 3-3 3"}],["rect",{"width":"13","height":"7","x":"8","y":"14","rx":"1"}]],"Eraser":[["path",{"d":"M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"}],["path",{"d":"m5.082 11.09 8.828 8.828"}]],"Image":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2","ry":"2"}],["circle",{"cx":"9","cy":"9","r":"2"}],["path",{"d":"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"}]],"Crop":[["path",{"d":"M6 2v14a2 2 0 0 0 2 2h14"}],["path",{"d":"M18 22V8a2 2 0 0 0-2-2H2"}]],"RotateCw":[["path",{"d":"M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}]],"Captions":[["rect",{"width":"18","height":"14","x":"3","y":"5","rx":"2","ry":"2"}],["path",{"d":"M7 15h4M15 15h2M7 11h2M13 11h4"}]],"Images":[["path",{"d":"m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16"}],["path",{"d":"M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2"}],["circle",{"cx":"13","cy":"7","r":"1","fill":"currentColor"}],["rect",{"x":"8","y":"2","width":"14","height":"14","rx":"2"}]],"PanelsTopLeft":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M3 9h18"}],["path",{"d":"M9 21V9"}]],"LayoutGrid":[["rect",{"width":"7","height":"7","x":"3","y":"3","rx":"1"}],["rect",{"width":"7","height":"7","x":"14","y":"3","rx":"1"}],["rect",{"width":"7","height":"7","x":"14","y":"14","rx":"1"}],["rect",{"width":"7","height":"7","x":"3","y":"14","rx":"1"}]],"GalleryHorizontal":[["path",{"d":"M2 3v18"}],["rect",{"width":"12","height":"18","x":"6","y":"3","rx":"2"}],["path",{"d":"M22 3v18"}]],"Focus":[["circle",{"cx":"12","cy":"12","r":"3"}],["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}]],"Video":[["path",{"d":"m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"}],["rect",{"x":"2","y":"6","width":"14","height":"12","rx":"2"}]],"Play":[["path",{"d":"M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"}]],"Pause":[["rect",{"x":"14","y":"3","width":"5","height":"18","rx":"1"}],["rect",{"x":"5","y":"3","width":"5","height":"18","rx":"1"}]],"BookmarkPlus":[["path",{"d":"M12 7v6"}],["path",{"d":"M15 10H9"}],["path",{"d":"M17 3a2 2 0 0 1 2 2v15a1 1 0 0 1-1.496.868l-4.512-2.578a2 2 0 0 0-1.984 0l-4.512 2.578A1 1 0 0 1 5 20V5a2 2 0 0 1 2-2z"}]],"RectangleHorizontal":[["rect",{"width":"20","height":"12","x":"2","y":"6","rx":"2"}]],"Mic":[["path",{"d":"M12 19v3"}],["path",{"d":"M19 10v2a7 7 0 0 1-14 0v-2"}],["rect",{"x":"9","y":"2","width":"6","height":"13","rx":"3"}]],"Square":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}]],"Gauge":[["path",{"d":"m12 14 4-4"}],["path",{"d":"M3.34 19a10 10 0 1 1 17.32 0"}]],"Speech":[["path",{"d":"M8.8 20v-4.1l1.9.2a2.3 2.3 0 0 0 2.164-2.1V8.3A5.37 5.37 0 0 0 2 8.25c0 2.8.656 3.054 1 4.55a5.77 5.77 0 0 1 .029 2.758L2 20"}],["path",{"d":"M19.8 17.8a7.5 7.5 0 0 0 .003-10.603"}],["path",{"d":"M17 15a3.5 3.5 0 0 0-.025-4.975"}]],"Repeat":[["path",{"d":"m17 2 4 4-4 4"}],["path",{"d":"M3 11v-1a4 4 0 0 1 4-4h14"}],["path",{"d":"m7 22-4-4 4-4"}],["path",{"d":"M21 13v1a4 4 0 0 1-4 4H3"}]],"Users":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}],["path",{"d":"M16 3.128a4 4 0 0 1 0 7.744"}],["path",{"d":"M22 21v-2a4 4 0 0 0-3-3.87"}],["circle",{"cx":"9","cy":"7","r":"4"}]],"CircleHelp":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}],["path",{"d":"M12 17h.01"}]],"CornerLeftUp":[["path",{"d":"M14 9 9 4 4 9"}],["path",{"d":"M20 20h-7a4 4 0 0 1-4-4V4"}]],"FileSymlink":[["path",{"d":"M4 11V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h7"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"m10 18 3-3-3-3"}]],"Files":[["path",{"d":"M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8"}],["path",{"d":"M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z"}],["path",{"d":"M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1"}]],"Globe":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"}],["path",{"d":"M2 12h20"}]],"MapPin":[["path",{"d":"M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"}],["circle",{"cx":"12","cy":"10","r":"3"}]],"LocateFixed":[["line",{"x1":"2","x2":"5","y1":"12","y2":"12"}],["line",{"x1":"19","x2":"22","y1":"12","y2":"12"}],["line",{"x1":"12","x2":"12","y1":"2","y2":"5"}],["line",{"x1":"12","x2":"12","y1":"19","y2":"22"}],["circle",{"cx":"12","cy":"12","r":"7"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"Compass":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"}]],"Navigation":[["polygon",{"points":"3 11 22 2 13 21 11 13 3 11"}]],"ScanLine":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M7 12h10"}]],"Bell":[["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}]],"CalendarClock":[["path",{"d":"M16 14v2.2l1.6 1"}],["path",{"d":"M16 2v4"}],["path",{"d":"M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5"}],["path",{"d":"M3 10h5"}],["path",{"d":"M8 2v4"}],["circle",{"cx":"16","cy":"16","r":"6"}]],"AlarmClockPlus":[["circle",{"cx":"12","cy":"13","r":"8"}],["path",{"d":"M5 3 2 6"}],["path",{"d":"m22 6-3-3"}],["path",{"d":"M6.38 18.7 4 21"}],["path",{"d":"M17.64 18.67 20 21"}],["path",{"d":"M12 10v6"}],["path",{"d":"M9 13h6"}]],"SkipForward":[["path",{"d":"M21 4v16"}],["path",{"d":"M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z"}]],"CircleCheck":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"BellOff":[["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742"}],["path",{"d":"m2 2 20 20"}],["path",{"d":"M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05"}]],"CalendarRange":[["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M16 2v4"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 2v4"}],["path",{"d":"M17 14h-6"}],["path",{"d":"M13 18H7"}],["path",{"d":"M7 14h.01"}],["path",{"d":"M17 18h.01"}]],"ListCollapse":[["path",{"d":"M10 5h11"}],["path",{"d":"M10 12h11"}],["path",{"d":"M10 19h11"}],["path",{"d":"m3 10 3-3-3-3"}],["path",{"d":"m3 20 3-3-3-3"}]],"Workflow":[["rect",{"width":"8","height":"8","x":"3","y":"3","rx":"2"}],["path",{"d":"M7 11v4a2 2 0 0 0 2 2h4"}],["rect",{"width":"8","height":"8","x":"13","y":"13","rx":"2"}]],"ListPlus":[["path",{"d":"M16 5H3"}],["path",{"d":"M11 12H3"}],["path",{"d":"M16 19H3"}],["path",{"d":"M18 9v6"}],["path",{"d":"M21 12h-6"}]],"FolderKanban":[["path",{"d":"M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"}],["path",{"d":"M8 10v4"}],["path",{"d":"M12 10v2"}],["path",{"d":"M16 10v6"}]],"ChartNoAxesCombined":[["path",{"d":"M12 16v5"}],["path",{"d":"M16 14v7"}],["path",{"d":"M20 10v11"}],["path",{"d":"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15"}],["path",{"d":"M4 18v3"}],["path",{"d":"M8 14v7"}]],"Flag":[["path",{"d":"M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"}]],"Network":[["rect",{"x":"16","y":"16","width":"6","height":"6","rx":"1"}],["rect",{"x":"2","y":"16","width":"6","height":"6","rx":"1"}],["rect",{"x":"9","y":"2","width":"6","height":"6","rx":"1"}],["path",{"d":"M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"}],["path",{"d":"M12 12V8"}]],"MessageSquareMore":[["path",{"d":"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z"}],["path",{"d":"M12 11h.01"}],["path",{"d":"M16 11h.01"}],["path",{"d":"M8 11h.01"}]],"Info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"Lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]],"BadgeCheck":[["path",{"d":"M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"}],["path",{"d":"m9 12 2 2 4-4"}]],"FileSearch":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["circle",{"cx":"11.5","cy":"14.5","r":"2.5"}],["path",{"d":"M13.3 16.3 15 18"}]],"ChevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"ScanText":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M7 8h8"}],["path",{"d":"M7 12h10"}],["path",{"d":"M7 16h6"}]],"PencilRuler":[["path",{"d":"M13 7 8.7 2.7a2.41 2.41 0 0 0-3.4 0L2.7 5.3a2.41 2.41 0 0 0 0 3.4L7 13"}],["path",{"d":"m8 6 2-2"}],["path",{"d":"m18 16 2-2"}],["path",{"d":"m17 11 4.3 4.3c.94.94.94 2.46 0 3.4l-2.6 2.6c-.94.94-2.46.94-3.4 0L11 17"}],["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}],["path",{"d":"m15 5 4 4"}]],"PenTool":[["path",{"d":"M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"}],["path",{"d":"m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"}],["path",{"d":"m2.3 2.3 7.286 7.286"}],["circle",{"cx":"11","cy":"11","r":"2"}]],"LassoSelect":[["path",{"d":"M7 22a5 5 0 0 1-2-4"}],["path",{"d":"M7 16.93c.96.43 1.96.74 2.99.91"}],["path",{"d":"M3.34 14A6.8 6.8 0 0 1 2 10c0-4.42 4.48-8 10-8s10 3.58 10 8a7.19 7.19 0 0 1-.33 2"}],["path",{"d":"M5 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"}],["path",{"d":"M14.33 22h-.09a.35.35 0 0 1-.24-.32v-10a.34.34 0 0 1 .33-.34c.08 0 .15.03.21.08l7.34 6a.33.33 0 0 1-.21.59h-4.49l-2.57 3.85a.35.35 0 0 1-.28.14z"}]],"Hand":[["path",{"d":"M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"}],["path",{"d":"M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"}],["path",{"d":"M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"}],["path",{"d":"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"}]],"Layers":[["path",{"d":"M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"}],["path",{"d":"M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"}],["path",{"d":"M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"}]],"ImageDown":[["path",{"d":"M10.3 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10l-3.1-3.1a2 2 0 0 0-2.814.014L6 21"}],["path",{"d":"m14 19 3 3v-5.5"}],["path",{"d":"m17 22 3-3"}],["circle",{"cx":"9","cy":"9","r":"2"}]],"Contact":[["path",{"d":"M16 2v2"}],["path",{"d":"M7 22v-2a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2"}],["path",{"d":"M8 2v2"}],["circle",{"cx":"12","cy":"11","r":"3"}],["rect",{"x":"3","y":"4","width":"18","height":"18","rx":"2"}]],"UserPen":[["path",{"d":"M11.5 15H7a4 4 0 0 0-4 4v2"}],["path",{"d":"M21.378 16.626a1 1 0 0 0-3.004-3.004l-4.01 4.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z"}],["circle",{"cx":"10","cy":"7","r":"4"}]],"UserPlus":[["path",{"d":"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"}],["circle",{"cx":"9","cy":"7","r":"4"}],["line",{"x1":"19","x2":"19","y1":"8","y2":"14"}],["line",{"x1":"22","x2":"16","y1":"11","y2":"11"}]],"CalendarDays":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"Clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6l4 2"}]],"CalendarPlus":[["path",{"d":"M16 19h6"}],["path",{"d":"M16 2v4"}],["path",{"d":"M19 16v6"}],["path",{"d":"M21 12.598V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8.5"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 2v4"}]],"Route":[["circle",{"cx":"6","cy":"19","r":"3"}],["path",{"d":"M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"}],["circle",{"cx":"18","cy":"5","r":"3"}]],"MapPinPlus":[["path",{"d":"M19.914 11.105A7.298 7.298 0 0 0 20 10a8 8 0 0 0-16 0c0 4.993 5.539 10.193 7.399 11.799a1 1 0 0 0 1.202 0 32 32 0 0 0 .824-.738"}],["circle",{"cx":"12","cy":"10","r":"3"}],["path",{"d":"M16 18h6"}],["path",{"d":"M19 15v6"}]],"Car":[["path",{"d":"M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"}],["circle",{"cx":"7","cy":"17","r":"2"}],["path",{"d":"M9 17h6"}],["circle",{"cx":"17","cy":"17","r":"2"}]],"BookMarked":[["path",{"d":"M10 2v8l3-3 3 3V2"}],["path",{"d":"M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"}]],"TextSearch":[["path",{"d":"M21 5H3"}],["path",{"d":"M10 12H3"}],["path",{"d":"M10 19H3"}],["circle",{"cx":"17","cy":"15","r":"3"}],["path",{"d":"m21 19-1.9-1.9"}]],"CornerUpLeft":[["path",{"d":"M20 20v-7a4 4 0 0 0-4-4H4"}],["path",{"d":"M9 14 4 9l5-5"}]],"Sigma":[["path",{"d":"M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2"}]],"Calculator":[["rect",{"width":"16","height":"20","x":"4","y":"2","rx":"2"}],["line",{"x1":"8","x2":"16","y1":"6","y2":"6"}],["line",{"x1":"16","x2":"16","y1":"14","y2":"18"}],["path",{"d":"M16 10h.01"}],["path",{"d":"M12 10h.01"}],["path",{"d":"M8 10h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M8 18h.01"}]],"Ruler":[["path",{"d":"M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"}],["path",{"d":"m14.5 12.5 2-2"}],["path",{"d":"m11.5 9.5 2-2"}],["path",{"d":"m8.5 6.5 2-2"}],["path",{"d":"m17.5 15.5 2-2"}]],"ListFilter":[["path",{"d":"M2 5h20"}],["path",{"d":"M6 12h12"}],["path",{"d":"M9 19h6"}]],"Link2":[["path",{"d":"M9 17H7A5 5 0 0 1 7 7h2"}],["path",{"d":"M15 7h2a5 5 0 1 1 0 10h-2"}],["line",{"x1":"8","x2":"16","y1":"12","y2":"12"}]],"SquarePen":[["path",{"d":"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"}],["path",{"d":"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"}]],"Library":[["path",{"d":"m16 6 4 14"}],["path",{"d":"M12 6v14"}],["path",{"d":"M8 8v12"}],["path",{"d":"M4 4v16"}]],"ArrowUpDown":[["path",{"d":"m21 16-4 4-4-4"}],["path",{"d":"M17 20V4"}],["path",{"d":"m3 8 4-4 4 4"}],["path",{"d":"M7 4v16"}]],"Grip":[["circle",{"cx":"12","cy":"5","r":"1"}],["circle",{"cx":"19","cy":"5","r":"1"}],["circle",{"cx":"5","cy":"5","r":"1"}],["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}],["circle",{"cx":"12","cy":"19","r":"1"}],["circle",{"cx":"19","cy":"19","r":"1"}],["circle",{"cx":"5","cy":"19","r":"1"}]],"CaseSensitive":[["path",{"d":"m2 16 4.039-9.69a.5.5 0 0 1 .923 0L11 16"}],["path",{"d":"M22 9v7"}],["path",{"d":"M3.304 13h6.392"}],["circle",{"cx":"18.5","cy":"12.5","r":"3.5"}]],"CornerRightDown":[["path",{"d":"m10 15 5 5 5-5"}],["path",{"d":"M4 4h7a4 4 0 0 1 4 4v12"}]],"Type":[["path",{"d":"M12 4v16"}],["path",{"d":"M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"}],["path",{"d":"M9 20h6"}]],"CirclePlus":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M8 12h8"}],["path",{"d":"M12 8v8"}]],"ArrowRightLeft":[["path",{"d":"m16 3 4 4-4 4"}],["path",{"d":"M20 7H4"}],["path",{"d":"m8 21-4-4 4-4"}],["path",{"d":"M4 17h16"}]],"CircleEllipsis":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M17 12h.01"}],["path",{"d":"M12 12h.01"}],["path",{"d":"M7 12h.01"}]],"FileText":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M10 9H8"}],["path",{"d":"M16 13H8"}],["path",{"d":"M16 17H8"}]],"File":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}]],"FileInput":[["path",{"d":"M4 11V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.706.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M2 15h10"}],["path",{"d":"m9 18 3-3-3-3"}]],"Folder":[["path",{"d":"M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"}]],"Pen":[["path",{"d":"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"}]],"PictureInPicture":[["path",{"d":"M2 10h6V4"}],["path",{"d":"m2 4 6 6"}],["path",{"d":"M21 10V7a2 2 0 0 0-2-2h-7"}],["path",{"d":"M3 14v2a2 2 0 0 0 2 2h3"}],["rect",{"x":"12","y":"14","width":"10","height":"7","rx":"1"}]],"CirclePause":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"10","x2":"10","y1":"15","y2":"9"}],["line",{"x1":"14","x2":"14","y1":"15","y2":"9"}]],"BellRing":[["path",{"d":"M10.268 21a2 2 0 0 0 3.464 0"}],["path",{"d":"M22 8c0-2.3-.8-4.3-2-6"}],["path",{"d":"M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"}],["path",{"d":"M4 2C2.8 3.7 2 5.7 2 8"}]],"ArrowDown":[["path",{"d":"M12 5v14"}],["path",{"d":"m19 12-7 7-7-7"}]],"ArrowUp":[["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],"ArrowRight":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"Star":[["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"}]],"LayoutPanelTop":[["rect",{"width":"18","height":"7","x":"3","y":"3","rx":"1"}],["rect",{"width":"7","height":"7","x":"3","y":"14","rx":"1"}],["rect",{"width":"7","height":"7","x":"14","y":"14","rx":"1"}]],"Paintbrush":[["path",{"d":"m14.622 17.897-10.68-2.913"}],["path",{"d":"M18.376 2.622a1 1 0 1 1 3.002 3.002L17.36 9.643a.5.5 0 0 0 0 .707l.944.944a2.41 2.41 0 0 1 0 3.408l-.944.944a.5.5 0 0 1-.707 0L8.354 7.348a.5.5 0 0 1 0-.707l.944-.944a2.41 2.41 0 0 1 3.408 0l.944.944a.5.5 0 0 0 .707 0z"}],["path",{"d":"M9 8c-1.804 2.71-3.97 3.46-6.583 3.948a.507.507 0 0 0-.302.819l7.32 8.883a1 1 0 0 0 1.185.204C12.735 20.405 16 16.792 16 15"}]],"Clock3":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6h4"}]],"User":[["path",{"d":"M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}],["circle",{"cx":"12","cy":"7","r":"4"}]],"CopyCheck":[["path",{"d":"m12 15 2 2 4-4"}],["rect",{"width":"14","height":"14","x":"8","y":"8","rx":"2","ry":"2"}],["path",{"d":"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"}]]};

 const ns="http://www.w3.org/2000/svg", E=AppUI.element;
 /** Walk owned content only, never expand another note recursively. */
 function passages(blocks){
  const list=[];
  for(const item of blocks){
   if(Array.isArray(item.runs))list.push(item);
   if(item.columns)for(const col of item.columns)if(col[0]?.type)list.push(...passages(col));
  }
  return list;
 }
 /** Choose an icon without replacing data values in the shared choice dialog. */
 function commands(title,items){
  return sheet(title,/** Return a single identifier through the enclosing dialog. */ (body,dialog)=>{
   const bar=E("div",undefined,"writing-buttons writing-choices");body.append(bar);
   for(const {value,label} of items)bar.append(action(symbols[value]||actions[Object.keys(actions).find(/** Resolve translated labels. */ name=>tr(name)===label)]||"Check",label,/** Commit only this choice. */ ()=>dialog.close(value)));
  });
 }
 const types=[
  ["callout","Callout","MessageSquareMore"],["attachment","File","Paperclip"],["document","Document excerpt","BookOpen"],
  ["sketch","Sketch","PencilRuler"],["contact","Contact","Contact"],["event","Event","CalendarDays"],["route","Route","Route"],
  ["source","Citation","BookMarked"],["formula","Formula","Sigma"],["outline","Contents","ListTree"],
  ["fragment","Shared passage","PanelsTopLeft"],["collection","Filtered collection","Library"]
 ];
 const symbols={text:"Pilcrow",transcript:"Speech",h1:"Heading1",h2:"Heading2",h3:"Heading3",bullet:"List",number:"ListOrdered",task:"ListChecks",quote:"Quote",code:"CodeXml",divider:"Minus",toggle:"PanelTopClose",table:"Table",columns:"Columns2",image:"Image",photos:"Images",video:"Video",audio:"Mic",page:"FilePlus2",link:"FileSymlink","note-reference":"FileSymlink",web:"Bookmark",point:"MapPin",reminder:"Bell",task_link:"ClipboardList",project_link:"FolderKanban",color:"Palette"};
 for(const [type,,name] of types)symbols[type]=name;
 const aliases={web:"phone call tel email message sms app address maps telefono chiama posta messaggio geo",point:"location map posizione mappa gps",fragment:"sync transclusion",route:"itinerary directions percorso",collection:"query filter",document:"pdf scan",source:"footnote quote",outline:"index toc",formula:"calculate equation math",attachment:"attach import",task:"checkbox todo",sketch:"pen drawing annotate",event:"date calendar appointment"};
 const actions={
  "Remove column item":"ListMinus","Group consecutive images":"Group","Load linked image":"Image","Show match":"Search",
  "Alternative text":"Accessibility","Wider left":"PanelRightOpen","Equal columns":"Columns2","Wider right":"PanelTop",
  "Fit":"Shrink","Stretch":"MoveHorizontal","Cover":"Expand","Original":"Crop",
  "Small image":"Minimize","Medium image":"RectangleHorizontal","Full width":"Maximize","Move to note":"FolderInput",
  "Copy to note":"Files","Move row up":"RowUp","Move row down":"RowDown","Move column left":"ColumnLeft",
  "Move column right":"ColumnRight","Create task":"ClipboardList","Make citation":"BookMarked","Convert to text":"Pilcrow",
  "Convert to bookmark":"Bookmark","Insert as text":"Pilcrow","Insert as link":"Link","Edit source":"PenLine",
  "Write before block":"ArrowUpToLine","Copy block link":"Link2","Caption":"Captions","Select section":"ListTree",
  "Select branch":"ListTree","Ungroup":"Ungroup","Start number":"ListOrdered","Add timestamp":"Clock",
  "Rotate":"RotateCw","Open destination":"ExternalLink","Move item up":"ChevronUp","Move item down":"ChevronDown",
  "Duplicate item":"CopyPlus","Insert below column group":"ArrowDownToLine","Move below columns":"LogOut","Callout":"MessageSquareMore",
  "Group in toggle":"PanelTopClose","Set destination":"Globe","Copy code":"Braces","Write after block":"ArrowDownFromLine",
  "Write in column":"CornerRightDown","Write beside block":"PanelRightOpen","Block actions":"GripVertical","Change block type":"Repeat2",
  "Insert below":"Plus","Delete block":"Trash2","Move up":"ArrowUp","Move down":"ArrowDown",
  "Select blocks":"SquareDashed","Select all":"Expand","Duplicate block":"Layers","Find and replace":"Search",
  "Block background":"Palette","Select cells":"Grid3X3","Cell":"SquareDashed","Row":"Rows3",
  "Align cells":"CellLayout","Align left":"CellLeft","Center horizontally":"CellCenter","Align right":"CellRight",
  "Align top":"CellTop","Center vertically":"CellMiddle","Align bottom":"CellBottom",
  "Column":"Columns3","Table":"Table","Column right":"ColumnInsert","Row below":"RowInsert",
  "Delete row":"RowRemove","Delete column":"ColumnRemove","Column layout":"Columns2","Add table column":"ColumnAppend",
  "More block types":"ChevronDown","Fewer block types":"ChevronUp","Choose image file":"Folder","Paste image URL":"Link",
  "Paste image":"ClipboardPaste","Photo group":"Images","Photo layout":"LayoutGrid","Add photos":"Camera",
  "Separate images":"Ungroup","Zoom photo":"ZoomIn","Convert to image":"ImageDown","Rename audio":"AudioLines",
  "Back":"ArrowLeft","Close":"X","Apply":"Check","Save":"Check",
  "Cancel":"X","Confirm":"Check","Color":"Palette","Copy selection":"Copy",
  "Cut selection":"Scissors","Paste text":"ClipboardType","Plain text":"ClipboardType","Inline link":"Link",
  "Bookmark card":"Bookmark","Media preview":"Eye","Image":"Image","Keep source formatting":"ClipboardList",
  "Match destination":"TextCursorInput","Duplicate":"CopyPlus","History":"History","Delete permanently":"Trash2",
  "Save as template":"FilePlus2","Save as copy":"CopyPlus","Templates":"Files","Page information":"Info",
  "Previous":"ChevronLeft","Next":"ChevronRight","Replace":"Replace","Replace all":"ReplaceAll",
  "Indent":"IndentIncrease","Outdent":"IndentDecrease","Remove":"Trash2","Add":"Plus",
  "Delete":"Trash2","Edit":"PenLine","Copy":"Copy","Insert":"Plus",
  "Open":"ExternalLink","Retry":"RefreshCw","Discard":"Trash2","Done":"Check",
  "Start writing…":"ArrowDownFromLine","+ Row":"RowAppend","+ Column":"ColumnAppend"
 };
 // Preserve the silhouette of the affected axis. The adjacent glyph identifies the operation.
 const sheetPaths={
  CellLayout:"M3 3h18v18H3z M7 10h10 M9 14h6",
  CellLeft:"M3 5h18 M3 10h11 M3 15h18 M3 20h11",
  CellCenter:"M3 5h18 M7 10h10 M3 15h18 M7 20h10",
  CellRight:"M3 5h18 M10 10h11 M3 15h18 M10 20h11",
  CellTop:"M3 4h18 M12 20V8m-4 4 4-4 4 4",
  CellMiddle:"M3 12h18 M12 2v6m-3-3 3 3 3-3 M12 22v-6m-3 3 3-3 3 3",
  CellBottom:"M3 20h18 M12 4v12m-4-4 4 4 4-4",
  RowRemove:"M3 5h18v6H3z M9 15l6 6m0-6-6 6",
  ColumnRemove:"M5 3h6v18H5z M15 9l6 6m0-6-6 6",
  RowInsert:"M3 4h18v5H3z M12 13v8m-4-4h8",
  ColumnInsert:"M4 3h5v18H4z M13 12h8m-4-4v8",
  RowAppend:"M3 3h18v4H3z M3 11h18 M12 15v7m-3.5-3.5h7",
  ColumnAppend:"M3 3h4v18H3z M11 3v18 M15 12h7m-3.5-3.5v7",
  RowUp:"M3 15h18v6H3z M12 11V3m-4 4 4-4 4 4",
  RowDown:"M3 3h18v6H3z M12 13v8m-4-4 4 4 4-4",
  ColumnLeft:"M15 3h6v18h-6z M11 12H3m4-4-4 4 4 4",
  ColumnRight:"M3 3h6v18H3z M13 12h8m-4-4 4 4-4 4"
 };
 for(const [name,d] of Object.entries(sheetPaths))icons[name]=[["path",{d}]];
 /** Render the licensed local stroke primitives without injecting markup into a note. */
 function icon(key){
  const node=document.createElementNS(ns,"svg");node.setAttribute("class","writing-icon");node.setAttribute("aria-hidden","true");node.setAttribute("viewBox","0 0 24 24");
  for(const [tag,attrs] of icons[key]||icons.FileText){
   const el=document.createElementNS(ns,tag);
   for(const [name,value] of Object.entries(attrs))if(name!=="key")el.setAttribute(name,value);
   node.append(el);
  }
  return node;
 }
 // The full accessible name remains on the control. Compact captions give the action and its scope.
 const shortNames={
  "Align cells":"Align","Align left":"Left","Center horizontally":"Center","Align right":"Right",
  "Align top":"Top","Center vertically":"Middle","Align bottom":"Bottom",
  "More block types":"More","Fewer block types":"Less","Change block type":"Change type","Find and replace":"Find / replace",
  "Write before block":"Write above","Write after block":"Write below","Write beside block":"Write beside",
  "Copy block link":"Copy link","Group in toggle":"Wrap in toggle","Move below columns":"Move outside",
  "Insert below column group":"Insert outside","Remove column item":"Remove item","Move item up":"Item up","Move item down":"Item down",
  "Move up":"Block up","Move down":"Block down","Move row up":"Row up","Move row down":"Row down",
  "Move column left":"Move left","Move column right":"Move right","Row below":"Insert row","Column right":"Insert column",
  "+ Row":"Append row","+ Column":"Append column","Add table column":"Append column","Duplicate block":"Duplicate",
  "Duplicate blocks":"Duplicate","Clear selection":"Done","Delete selected blocks":"Delete","Delete selection":"Delete",
  "Group consecutive images":"Group photos","Choose image file":"From device",
  "Paste image URL":"From URL","Paste image":"Paste","Copy selection":"Copy","Cut selection":"Cut","Paste text":"Paste",
  "Inline link":"Link","Bookmark card":"Bookmark","Media preview":"Preview","Make independent copy":"Detach",
  "Copy coordinates":"Copy","Add to calendar":"Calendar","Link point":"Point","Link note":"Note link",
  "Web link":"Web","Audio note":"Audio","Bullet list":"Bullets","Numbered list":"Numbers","Photo group":"Gallery",
  "Document excerpt":"Excerpt","Filtered collection":"Collection"
 };
 let localizedNames;
 /** Resolve both translatable keys and names previously localized by the native editor. */
 function shortName(label){
  if(!localizedNames){
   localizedNames=new Map();
   for(const [full,brief] of Object.entries(shortNames))localizedNames.set(tr(full),tr(brief));
  }
  return localizedNames.get(tr(label))||tr(label);
 }
 /** Caption only commands in a choice surface, never the source text of a note. */
 function caption(control){
  if(!control||control.querySelector(".command-name")||!control.getAttribute("aria-label"))return;
  const name=E("span",shortName(control.getAttribute("aria-label")),"command-name");
  name.setAttribute("aria-hidden","true");control.append(name);
 }
 /** Apply a consistent touch target and localized name to a command. */
 function paint(node,key,label){
  node.setAttribute("aria-label",tr(label));node.removeAttribute("data-fa-text");node.classList.remove("icon-label");node.classList.add("writing-command");
  node.replaceChildren(icon(key));return node;
 }
 /** Report a failed asynchronous command without changing the note. */
 function report(error){AppUI.ask(error?.message||String(error),null,{confirmLabel:"Close"});}
 /** Build an icon command that never submits the editor form. */
 function action(key,label,fn){
  const b=E("button");b.type="button";paint(b,key,label);
  b.dataset.shortName=shortName(label);
  b.onclick=/** Keep failures local to the command. */ async e=>{e.preventDefault();e.stopPropagation();try{await fn(e);}catch(error){report(error);}};
  return b;
 }
 /** Map only known commands, keeping the names of user-created choices visible. */
 function identify(node,label){
  let key=actions[label];
  if(!key&&label?.startsWith(tr("Move to column")+" ")){
   const index=Number(label.split(" ").at(-1));
   paint(node,"Columns3",label);
   if(index>=1&&index<=3){
    const fill=document.createElementNS(ns,"rect");
    fill.setAttribute("x",String(3+(index-1)*6));fill.setAttribute("y","4");
    fill.setAttribute("width","6");fill.setAttribute("height","16");fill.setAttribute("fill","currentColor");
    node.firstElementChild.append(fill);
   }
   return node;
  }
  if(key)paint(node,key,label);
  return node;
 }
 /** Decorate just the controls in a newly opened command surface. */
 function surface(container){
  for(const b of container.querySelectorAll("button,summary")){
   if(b.matches(".writing-command,[data-block-choice],[data-column-count],[data-layout]")||b.querySelector(".image-size-preview,.photo-layout-sample"))continue;
   if(container.matches("dialog")&&!b.matches("[data-fa-text],.icon-label,button[type=submit],button[value=cancel],#page-menu>button,#page-menu summary"))continue;
   const label=b.getAttribute("aria-label")||b.textContent.trim();
   const key=Object.keys(actions).find(/** Compare translated commands too. */ name=>tr(name)===label);
   if(key)paint(b,actions[key],label);
   else if(b.classList.contains("icon-label")&&b.querySelector("svg")){
    const svg=b.querySelector("svg");b.classList.remove("icon-label");b.classList.add("icon-only");b.replaceChildren(svg);
   }
  }
  if(container.matches(".block-menu")){
   for(const node of container.querySelectorAll("button[aria-label]:not(.block-color)")){
    if(node.closest(".notes-picker-head,.block-color-heading")||node.querySelector(".command-name"))continue;
    if(node.querySelector("svg,.notes-column-preview,.photo-layout-sample,.image-size-preview,.writing-ratio"))caption(node);
   }
  }else if(container.id==="page-menu"){
   for(const node of container.querySelectorAll(".editor-command-list .writing-command:not(#close-page-menu)"))caption(node);
  }
 }
 /** Limit observers to dialog creation, never traverse content on character edits. */
 function install(){
  if(document.body.dataset.writingKit)return;
  document.body.dataset.writingKit="1";
  const page=document.getElementById("page-menu");if(page)surface(page);
  document.addEventListener("toggle",/** Apply on open after shared controls have populated. */ e=>{
   if(e.target.matches("dialog[open]")&&document.body.dataset.view==="edit"&&!e.target.matches(".writing-sheet"))surface(e.target);
  },true);
 }
 /** Await a local modal edit. Escaping, closing or cancelling returns null. */
 function sheet(title,build){
  const dialog=E("dialog",undefined,"writing-sheet"),form=E("form"),head=E("header"),body=E("div",undefined,"writing-fields");
  dialog.setAttribute("aria-label",tr(title));let value=null;
  head.append(E("strong",tr(title)),action("X","Cancel",/** Close without committing. */ ()=>dialog.close()));
  form.append(head,body);dialog.append(form);document.body.append(dialog);
  const read=build(body,dialog);
  if(read){
   const ok=paint(E("button"),"Check","Apply");ok.type="submit";head.append(ok);
  }
  form.onsubmit=/** Validate once, retaining entered data on failure. */ e=>{
   e.preventDefault();if(!read)return;
   try{value=read();dialog.close();}catch(err){let out=form.querySelector("output");if(!out){out=E("output");form.append(out);}out.textContent=err.message;}
  };
  return new Promise(/** Dispose the whole transient UI, including its inputs. */ resolve=>{
   dialog.onclose=/** Release the dialog before returning focus to the editor. */ ()=>{dialog.remove();resolve(value??(dialog.returnValue||null));};
   dialog.showModal();
  });
 }
 /** Normalize supported communication targets, retaining visible prose independently. */
 function destination(value){
  const text=String(value||"").trim();
  if(!text||text.length>8192||/[\x00-\x1f\x7f\\]|%(?:0[a-f\d]|1[a-f\d]|7f|5c)/i.test(text))return "";
  if(/^(tel|sms):/i.test(text)){
   const clean=text.replace(/[ ().-]/g,"").toLowerCase();
   return /^(tel|sms):\+?\d{3,15}$/.test(clean)?clean:"";
  }
  if(/^mailto:[a-z\d_.+-]+@[a-z\d.-]+\.[a-z]{2,63}$/i.test(text))return "mailto:"+text.slice(7);
  const geo=text.match(/^geo:(-?[\d.]+),(-?[\d.]+)(?:\?q=[^#]{1,512})?$/);
  if(geo&&Math.abs(Number(geo[1]))<=90&&Math.abs(Number(geo[2]))<=180)return text;
  if(/^mnml:(note|point|task|project)\/[a-f0-9-]{36}(#[a-f0-9-]{36})?$/.test(text))return text;
  try{const u=new URL(text);if(["https:","http:"].includes(u.protocol)&&!u.username&&!u.password&&u.href.length<=8192)return u.href;}catch{}
  return "";
 }
 /** Choose an app action using an icon. No clipboard contents or remote metadata are read. */
 function linkSheet(initial="",label=null,internal=null){
  return sheet("Link",/** Supply the destination field and optional bookmark title. */ body=>{
   const input=E("input"),name=E("input"),tools=E("div",undefined,"writing-buttons");
   input.type="text";input.maxLength=8192;input.autofocus=true;input.value=initial;input.placeholder="https://";input.setAttribute("aria-label",tr("Destination"));
   name.value=label||"";name.placeholder=tr("Title");name.maxLength=256;name.setAttribute("aria-label",tr("Title"));
   let mode="";
   const choices=[["Globe","Web link","https://","url"],["Phone","Call","tel:","tel"],["MessageSquare","Message","sms:","tel"],["Mail","Email","mailto:","email"],["Map","Place","geo:0,0?q=","text"]];
   for(const [symbol,text,prefix,keyboard] of choices){
    tools.append(action(symbol,text,/** Preserve the address between related actions. */ e=>{
     const prior=input.value.replace(/^(tel:|sms:|mailto:|geo:0,0\?q=|https?:\/\/)/i,"");
     mode=prefix;input.value=prefix+prior;input.inputMode=keyboard;input.focus();
     for(const b of tools.children)b.setAttribute("aria-pressed",String(b===e.target.closest("button")));
    }));
   }
   if(internal)for(const [kind,symbol,text] of [["note","FileSymlink","Link note"],["point","MapPin","Link point"],["task","ClipboardList","Task"],["project","FolderKanban","Project"]])
    tools.append(action(symbol,text,/** Choose a live destination without copying its body. */ async()=>{const v=await internal(kind);if(v){input.value=v;mode="";}}));
   if(initial)tools.append(action("Unlink","Remove link",/** An empty destination removes the mark. */ ()=>{mode="";input.value="";input.focus();}));
   body.append(tools,input);if(label!==null)body.append(name);
   return /** Emit only validated data. */ ()=>{
    let value=input.value.trim();
    if(mode.startsWith("geo:")&&value.startsWith(mode))value=mode+encodeURIComponent(value.slice(mode.length));
    const url=destination(value);
    if(!url&&(value||label!==null))throw Error(tr("Invalid link URL"));
    return label===null?url:{url,label:name.value};
   };
  });
 }
 /** Route references only where the local Planner navigation contract is present. */
 function ctxPhone(){return document.body.dataset.view==="edit";}
 /** Dispatch only a verified action and leave Android confirmation to the foreground activity. */
 function open(value){
  const url=destination(value);
  if(!url)throw Error(tr("Invalid link URL"));
  if(url.startsWith("mnml:")){
   const [kind,tail]=url.slice(5).split("/"),[id,anchor]=tail.split("#");
   if(window.mnmlLaptop||!ctxPhone())throw Error(tr("Open on phone"));
   if(kind==="point")return PointLibrary.guide(id);
   const path=kind==="note"?"/planner/edit/?id="+id+(anchor?"#"+anchor:""):"/planner/"+kind+"s/?id="+id;
   if(window.peaPlannerNavigate)return window.peaPlannerNavigate(path);
   location.assign(path);return;
  }
  if(window.PeaNative?.noteDestination)return window.PeaNative.noteDestination(url);
  if(/^https?:/.test(url))window.open(url,"_blank","noopener,noreferrer");else location.assign(url);
 }
 /** Present the real target before opening or copying it. */
 function inspect(url,edit=null){
  const kind=url.split(":")[0];
  return sheet("Link",/** Only a deliberate action launches another application. */ (body,dialog)=>{
   const bar=E("div",undefined,"writing-buttons");
   bar.append(action(({tel:"Phone",sms:"MessageSquare",mailto:"Mail",geo:"Map",mnml:"FileSymlink"})[kind]||"ExternalLink","Open",/** Handoff after closing transient UI. */ ()=>{dialog.close();open(url);}),
    action("Copy","Copy",/** Copy the actual number or destination. */ async()=>{await navigator.clipboard.writeText(url.replace(/^(tel|sms|mailto):/,""));dialog.close();}));
   if(edit)bar.append(action("PenLine","Edit",/** Keep the same linked span selected for editing. */ ()=>{dialog.close();edit();}));
   body.append(E("p",url),bar);
  });
 }

 /** Evaluate decimal arithmetic with a bounded parser. No code, globals or property access. */
 function calculate(source){
  if(source.length>512)throw Error("…");
  const input=source.replaceAll("×","*").replaceAll("÷","/").trim();
  let at=0;
  /** Read the next operator while treating spaces as separators. */
  function next(){while(/\s/.test(input[at]||""))at++;return input[at];}
  /** Parse precedence and right associative powers within a finite expression. */
  function expression(min,depth){
   if(depth>64)throw Error("…");
   const token=next();let value;
   if(token==="("){at++;value=expression(0,depth+1);if(next()!==")")throw Error(")");at++;}
   else if(token==="-"||token==="+"){at++;value=(token==="-"?-1:1)*expression(3,depth+1);}
   else{
    const n=input.slice(at).match(/^(?:\d+(?:[.,]\d*)?|[.,]\d+)/);if(!n)throw Error("?");
    value=Number(n[0].replace(",","."));at+=n[0].length;
   }
   for(;;){
    const op=next(),rank=({"+":1,"-":1,"*":2,"/":2,"^":3})[op];
    if(!rank||rank<min)break;
    at++;const rhs=expression(rank+(op==="^"?0:1),depth+1);
    value=op==="+"?value+rhs:op==="-"?value-rhs:op==="*"?value*rhs:op==="/"?value/rhs:value**rhs;
   }
   if(!Number.isFinite(value))throw Error("∞");
   return value;
  }
  const answer=expression(0,0);
  if(next())throw Error("?");
  return String(Number(answer.toPrecision(13)));
 }
 /** Format local date-time controls while persisting absolute instants. */
 function localDate(value){const d=new Date(value);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
 /** Edit metadata in one cancellable form rather than a chain of partially committed prompts. */
 function fields(b){
  const now=Date.now();
  const schemas={
   contact:[["label","Name"],["phone","Phone","tel"],["email","Email","email"]],
   formula:[["text","Formula"],["unit","Unit"]],
   event:[["label","Title"],["start","Start","datetime-local",now],["end","End","datetime-local",now+3600000],["place","Place"]],
   source:[["label","Source"],["text","Quote","textarea"],["destination","Destination"]],
   collection:[["text","Search"],["kind","Collection",["note","task","project","point"]]],
   route:[["label","Title"]],document:[["label","Title"],["page","Page","number"],["text","Excerpt","textarea"]],
   attachment:[["label","Title"]],callout:[["tone","Style",["info","tip","warning","decision"]]],
   outline:[["depth","Heading depth",["1","2","3"]],["media","Photo",["yes","no"]]],
   sketch:[["label","Description"]]
  };
  return sheet(types.find(/** Resolve the localized kind. */ item=>item[0]===b.type)[1],/** Keep the mutable draft local until submit. */ body=>{
   const inputs={};
   for(const [key,title,kind="text",fallback] of schemas[b.type]){
    const label=E("label",tr(title),"app-field"),n=E(Array.isArray(kind)?"select":kind==="textarea"?"textarea":"input");
    if(Array.isArray(kind))for(const option of kind)n.append(new Option(tr(option),option));
    else if(kind!=="textarea")n.type=kind;
    if(kind==="datetime-local")n.value=localDate(b[key]||fallback);
    else if(key==="media")n.value=b.media?"yes":"no";
    else if(b[key]!=null)n.value=String(b[key]);
    if(key==="page"){n.min=1;n.max=100000;}
    n.required=["start","end","page"].includes(key)||key==="text"&&b.type==="formula";
    n.maxLength=kind==="textarea"?15000:256;inputs[key]=n;label.append(n);body.append(label);
   }
   const output=E("output");
   if(b.type==="formula"){
    body.append(output);
    inputs.text.oninput=/** Preview the result without marking the note dirty. */ ()=>{try{output.textContent="= "+calculate(inputs.text.value);}catch{output.textContent="…";}};
    inputs.text.oninput();
   }
   return /** Normalize communication routes, time ranges and source references. */ ()=>{
    const result={...b};
    for(const [key,n] of Object.entries(inputs)){
     const value=n.value.trim();
     if(["start","end"].includes(key))result[key]=new Date(value).toISOString();
     else if(key==="media")result.media=value==="yes";
     else if(["depth","page"].includes(key))result[key]=Number(value);
     else if(key==="phone")result[key]=value.replace(/[ ().-]/g,"");
     else result[key]=value;
    }
    if(result.type==="contact"){
     if(!result.phone&&!result.email||result.phone&&!destination("tel:"+result.phone)||result.email&&!destination("mailto:"+result.email))throw Error(tr("Invalid contact"));
    }
    if(result.type==="event"){
     if(result.start>=result.end)throw Error(tr("Invalid event dates"));
     result.zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    if(result.destination){result.destination=destination(result.destination);if(!result.destination)throw Error(tr("Invalid link URL"));}
    if(result.type==="formula")calculate(result.text);
    return result;
   };
  });
 }
 /** Draw normalized strokes in a scalable, non-executable SVG. */
 function ink(lines){
  const svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 640 400");svg.classList.add("writing-sketch");
  for(const line of lines){
   const path=document.createElementNS(ns,"path");let d="";
   for(let i=0;i<line.length;i+=2)d+=(i?"L":"M")+line[i]*640+" "+line[i+1]*400;
   path.setAttribute("d",d);svg.append(path);
  }
  return svg;
 }
 /** A cancellable pressure-independent pen canvas. Reopening retains individual editable strokes. */
 function draw(b){
  return sheet("Sketch",/** Bind input only for the lifetime of the drawing modal. */ body=>{
   const strokes=structuredClone(b.strokes||[]),box=E("div"),bar=E("div",undefined,"writing-buttons");
   let erasing=false,pen=null;
   /** Repaint the drawing following a committed stroke or erasure. */
   function redraw(){box.replaceChildren(ink(strokes));}
   const eraser=action("Eraser","Eraser",/** Toggle stroke removal. */ ()=>{erasing=!erasing;eraser.setAttribute("aria-pressed",String(erasing));});
   bar.append(eraser,action("Undo2","Undo",/** Remove the last stroke. */ ()=>{strokes.pop();redraw();}));
   box.className="writing-pad";body.append(box,bar);redraw();
   /** Convert current screen coordinates to persistent normalized space. */
   function point(e){
    const rect=box.getBoundingClientRect();
    return [Math.max(0,Math.min(1,(e.clientX-rect.x)/rect.width)),Math.max(0,Math.min(1,(e.clientY-rect.y)/rect.height))].map(/** Bound serialized precision. */ x=>+x.toFixed(4));
   }
   box.onpointerdown=/** Start a stroke, or remove the nearest matching stroke. */ e=>{
    if(!e.isPrimary)return;
    const [x,y]=point(e);
    if(erasing){
     for(let i=strokes.length-1;i>=0;i--){
      for(let j=0;j<strokes[i].length;j+=2)if(Math.hypot(strokes[i][j]-x,strokes[i][j+1]-y)<.04){strokes.splice(i,1);redraw();return;}
     }return;
    }
    if(strokes.length>=500)return;
    box.setPointerCapture(e.pointerId);pen=[x,y];strokes.push(pen);redraw();
   };
   box.onpointermove=/** Extend only the live path, retaining completed vectors. */ e=>{
    if(!pen||!box.hasPointerCapture(e.pointerId)||pen.length>=10000)return;
    const [x,y]=point(e);pen.push(x,y);
    const path=box.firstChild.lastChild;if(path)path.setAttribute("d",path.getAttribute("d")+"L"+x*640+" "+y*400);
   };
   box.onlostpointercapture=/** Stop accepting points after release or interruption. */ ()=>{pen=null;};
   return /** Reject oversized ink before changing the note. */ ()=>{
    if(strokes.flat().length>100000)throw Error(tr("Drawing exceeds limits"));
    return {...b,strokes};
   };
  });
 }
 /** Let the OS choose a file, keeping bytes with note assets rather than history. */
 async function attach(b,ctx){
  const file=await new Promise(/** Handle cancellation independently of successful selection. */ resolve=>{
   const input=E("input");input.type="file";input.accept=b.type==="document"?"application/pdf,text/plain,image/*":"*/*";
   input.onchange=/** Consume only the chosen file. */ ()=>resolve(input.files[0]);
   input.oncancel=/** Leave insertion untouched. */ ()=>resolve(null);input.click();
  });
  if(!file)return null;
  if(!file.size||file.size>8388608)throw Error(tr("Attachment limit: 8 MiB each, 24 MiB per note, 40 attachments"));
  const value={...b,label:file.name,asset:crypto.randomUUID()};
  if(b.type==="document"){value.page=1;value.text=file.type==="text/plain"?(await file.slice(0,12000).text()):"";}
  const result=b.type==="document"?await fields(value):value;if(!result)return null;
  const data=await new Promise(/** Read selected file only after the user confirms its metadata. */ (resolve,reject)=>{
   const reader=new FileReader();reader.onload=/** Strip the data URL prefix. */ ()=>resolve(reader.result.split(",")[1]);
   reader.onerror=/** Reject failed imports. */ ()=>reject(reader.error);reader.readAsDataURL(file);
  });
  ctx.stageFile({id:value.asset,data,mime:"application/octet-stream"},b.asset);
  return result;
 }
 /** Get a reference to a user-selected Point using the normal permissions. */
 async function pickPoint(ctx){
  const {points,folders}=await ctx.request("points_list",{});
  if(!points.length)throw Error(tr("Point unavailable"));
  return AppUI.choose(tr("Link point"),points.map(/** Keep identical labels distinct by identity. */ p=>{
   const folder=folders?.find(/** Distinguish identically named places. */ f=>f.id===p.folder);
   return {value:p.id,label:[p.name,folder?.name,p.latitude.toFixed(5)+", "+p.longitude.toFixed(5)].filter(Boolean).join(" · ")};
  }));
 }
 /** Create one value without mutating the editor until all input is ready. */
 async function create(type,ctx){
  const b={type};
  if(type==="attachment"||type==="document")return attach(b,ctx);
  if(type==="point"||type==="route"){
   const id=await pickPoint(ctx);
   if(!id)return null;
   return type==="point"?{type,point_id:id}:{type,stops:[{id,text:""}],label:""};
  }
  if(type==="task_link"||type==="project_link"){
   const id=await Planner.choose(type==="task_link"?"task":"project");return id?{type,target_id:id}:null;
  }
  if(type==="fragment"){
   const id=await ctx.chooseNote();if(!id||id===ctx.id())return null;
   const source=await ctx.request("get",{id,compact_assets:true});
   const items=passages(source.blocks).filter(/** Link to an existing named passage without storing its private text. */ v=>v.anchor&&v.runs);
   if(!items.length)return {type,id};
   const target=await AppUI.choose(tr("Shared passage"),items.map(/** Select a source by visible words. */ v=>({value:v.anchor,label:v.runs.map(/** Read each run. */ r=>r.text).join("").slice(0,100)})));
   return target?{type,id,target}:null;
  }
  if(type==="toggle")return {type,runs:[],columns:[[{type:"text",runs:[]}]]};
  if(type==="callout")return {type,tone:"info",runs:[],columns:[[{type:"text",runs:[]}]]};
  if(type==="sketch")return draw(b);
  if(type==="outline")return {type,depth:3,media:true};
  if(type==="web"){const link=await linkSheet("","",ctx.internal);return link?{type,...link}:null;}
  return fields(b);
 }

 /** Construct an accessible value row. Only user data is visible beside its glyph. */
 function entry(parent,symbol,text,fn){
  const button=action(symbol,text,fn);button.className="writing-entry";button.append(E("span",text));parent.append(button);return button;
 }
 /** Fetch only authorized phone projections. Keep results out of serialized note data. */
 async function results(b,ctx){
  if(b.kind==="note"){
   const rows=(await ctx.request("list",{q:b.text,limit:100})).notes;
   return rows.map(/** Store only ephemeral labels. */ n=>[n.id,n.display_title]);
  }
  const points=b.kind==="point",items=points?(await ctx.request("points_list",{})).points:(await ctx.request("planner_list",{})).records;
  const rows=[];
  for(const item of items){
   if(!points&&item.kind!==b.kind)continue;
   const name=item.name||item.title||tr("Untitled");
   if(name.toLocaleLowerCase().includes(b.text.toLocaleLowerCase()))rows.push([item.id,name]);
  }
  return rows.sort(/** Keep name order stable for non-note collections. */ (a,b)=>a[1].localeCompare(b[1]));
 }
 /** Mount a live query, outline or passage and discard asynchronous results after replacement. */
 async function project(host,b,ctx,flow){
  host.replaceChildren();
  if(b.type==="outline"){
   const selector="[data-type=h1],[data-type=h2],[data-type=h3],[data-column-type=h1],[data-column-type=h2],[data-column-type=h3]";
   for(const node of flow.root.querySelectorAll(selector+(b.media?",.block-image img,.note-block[data-type=audio],.note-block[data-type=point]":""))){
    const type=node.dataset.type||node.dataset.columnType,level=Number(type?.[1]);
    if(level>b.depth)continue;
    const label=node.alt||node.querySelector(".writing-stop .writing-entry span")?.textContent||node.block?.label||node.querySelector(".block-text")?.textContent||(level?node.textContent:"")||tr(type==="audio"?"Audio note":type==="point"?"Link point":"Photo");
    const link=entry(host,symbols[type]||"Image",label.slice(0,120),/** Reveal the exact occurrence without activating the keyboard. */ ()=>flow.reveal(node));
    link.style.paddingInlineStart=((level||1)-1)*.75+"rem";
   }
  }else if(b.type==="fragment"){
   const source=await ctx.request("get",{id:b.id,compact_assets:true});
   if(!host.isConnected)return;
   const choices=passages(source.blocks);
   const part=b.target?choices.find(/** Match the stable source anchor. */ v=>v.anchor===b.target):choices.find(/** Use the first passage of an unanchored note. */ v=>v.runs?.length);
   if(!part)throw Error(tr("Record unavailable"));
   const label=part.runs.map(/** Read visible text without following other links. */ v=>v.text).join("");
   entry(host,"PanelsTopLeft",label||source.display_title,/** Verify the target anew on entry. */ ()=>open("mnml:note/"+b.id+(b.target?"#"+b.target:"")));
   host.append(action("Snowflake","Make independent copy",/** Require explicit consent before detaching a snapshot. */ async()=>{
    if(await AppUI.ask("Copy this text into the current note?"))flow.replace({type:"text",runs:structuredClone(part.runs)});
   }));
  }else{
   const list=await results(b,ctx);if(!host.isConnected)return;
   if(b.reverse)list.reverse();host.classList.toggle("writing-grid",b.view==="grid");
   for(const [id,title] of list)entry(host,({task:"ClipboardList",note:"FileText",project:"FolderKanban",point:"MapPin"})[b.kind],title,/** Navigate through the same gate as a direct reference. */ ()=>open("mnml:"+b.kind+"/"+id));
  }
  if(!host.childElementCount)host.append(E("span","—"));
 }
 /** Update only outlines after structural and heading changes, coalescing keystrokes. */
 function update(root){
  if(root.outlineFrame||!root.querySelector(".writing-outline"))return;
  root.outlineFrame=requestAnimationFrame(/** Refresh connected indices once per frame. */ ()=>{
   root.outlineFrame=0;
   for(const panel of root.querySelectorAll(".writing-outline"))panel.refreshIndex();
  });
 }
 /** Render a saved place independently of live location. Guidance always requires a user gesture. */
 async function place(host,id,ctx){
  const p=await ctx.request("point_get",{id});if(!host.isConnected)return;
  if(!p)throw Error(tr("Point unavailable"));
  const coords=p.latitude+", "+p.longitude,bar=E("div",undefined,"writing-buttons");
  entry(host,"MapPin",p.name||coords,/** Toggle the saved fix details without starting sensors. */ ()=>{details.hidden=!details.hidden;});
  const details=E("p",coords+" · ±"+p.accuracy+" m · "+new Date(p.captured).toLocaleString());
  details.hidden=true;
  bar.append(action("Compass","Guide",/** Delegate sensing and teardown to Points. */ ()=>PointLibrary.guide(id)),
   action("Map","Map",/** Hand off only the saved coordinates. */ ()=>open("geo:"+p.latitude+","+p.longitude+"?q="+encodeURIComponent(coords))),
   action("Copy","Copy coordinates",/** Copy the saved coordinates only. */ ()=>navigator.clipboard.writeText(coords)),
   action("Share2","Share",/** Allow lower precision without modifying the source. */ async()=>{
    const precision=await AppUI.choose(tr("Share"),[3,5,7].map(/** Preview exactly what leaves the note. */ n=>({value:String(n),label:p.latitude.toFixed(n)+", "+p.longitude.toFixed(n)})));
    if(!precision)return;
    const text=p.latitude.toFixed(+precision)+", "+p.longitude.toFixed(+precision);
    if(window.PeaNative?.noteDestination)window.PeaNative.noteDestination("share:"+text);
    else if(navigator.share)await navigator.share({text});else await navigator.clipboard.writeText(text);
   }));
  host.append(details,bar);
 }
 /** Restore the original file only on an explicit export command. */
 function bytes(asset){
  if(!asset?.data)throw Error(tr("Attachment unavailable"));
  return Uint8Array.from(atob(asset.data),/** Decode each byte exactly once. */ ch=>ch.charCodeAt(0));
 }
 /** Export a single event without syncing the note or any other linked records. */
 function calendar(b){
  if(window.PeaNative?.noteDestination)return window.PeaNative.noteDestination("calendar:"+JSON.stringify({label:b.label,start:Date.parse(b.start),end:Date.parse(b.end),place:b.place}));
  const utc=/** Render UTC instants for interchange. */ d=>d.replace(/[-:]/g,"").replace(/\.\d+Z$/,"Z");
  const clean=/** Keep data from creating additional calendar fields. */ t=>t.replace(/[\n\r]/g," ").replace(/[,;\\]/g,"\\$&");
  const data=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//mnml//Notes//EN","BEGIN:VEVENT","UID:"+crypto.randomUUID(),"DTSTAMP:"+utc(new Date().toISOString()),"DTSTART:"+utc(b.start),"DTEND:"+utc(b.end),"SUMMARY:"+clean(b.label),"LOCATION:"+clean(b.place),"END:VEVENT","END:VCALENDAR",""].join("\r\n");
  return AppUI.download(new Blob([data],{type:"text/calendar"}),"event.ics");
 }
 /** Render an independent object with a guarded replacement callback for async edits. */
 function render(host,b,ctx,flow){
  const card=E("section",undefined,"writing-object"),body=E("div"),bar=E("div",undefined,"writing-buttons");
  card.dataset.kind=b.type;card.append(body,bar);host.append(card);
  /** Add a command to this object only. */
  function add(key,label,fn){bar.append(action(key,label,fn));}
  /** Refresh this occurrence only after a successful metadata edit. */
  async function edit(){const next=await fields(b);if(next)flow.replace(next);}
  /** Refresh derived information without dirtying the source. */
  function refresh(){
   if(!card.isConnected)return;
   project(body,b,ctx,flow).catch(/** Never fall back to a cached, private excerpt. */ ()=>body.replaceChildren(E("span",tr("Record unavailable"))));
  }
  if(["outline","collection","fragment"].includes(b.type)){
   if(b.type==="outline"){card.classList.add("writing-outline");card.refreshIndex=refresh;}
   requestAnimationFrame(refresh);add("RefreshCw","Refresh",refresh);
   if(b.type!=="fragment")add("Settings","Settings",edit);
   if(b.type==="collection"){
    add("ArrowUpDown","Sort",/** Reverse the current result order. */ ()=>flow.replace({...b,reverse:!b.reverse}));
    add("LayoutGrid","Layout",/** Switch between compact list and grid. */ ()=>flow.replace({...b,view:b.view==="grid"?"list":"grid"}));
   }
   return;
  }
  if(b.type==="web"){
   entry(body,"Bookmark",b.label||b.url,/** Preview the true destination before leaving. */ ()=>inspect(b.url));
   if(b.label)body.append(E("small",/^https?:/.test(b.url)?new URL(b.url).hostname:b.url));
   add("PenLine","Edit",/** Keep the label independent of the destination. */ async()=>{const v=await linkSheet(b.url,b.label,ctx.internal);if(v)flow.replace({...b,...v});});
   add("Copy","Copy",/** Copy the actual target only. */ ()=>navigator.clipboard.writeText(b.url));
   if(["video","youtube"].includes(NotesMedia.classify(b.url)?.kind))add("Video","Video",/** Switch presentation without changing the address. */ ()=>flow.replace({...b,type:"video"}));
   return;
  }
  if(b.label)body.append(E("strong",b.label));
  if(b.type==="point"||b.type==="route"){
   const items=b.type==="point"?[{id:b.point_id}]:b.stops;
   for(const [index,stop] of items.entries()){
    const item=E("div",undefined,"writing-stop"),info=E("div");item.append(info);
    place(info,stop.id,ctx).then(/** Refresh the derived landmark label after loading. */ ()=>update(flow.root)).catch(/** Retain the stop if the destination was deleted. */ ()=>info.replaceChildren(E("span",tr("Point unavailable"))));
    if(stop.text)item.append(E("p",stop.text));
    if(b.type==="route"){
     const controls=E("div",undefined,"writing-buttons");
     /** Replace the itinerary without mutating its saved Point sources. */
     function move(delta){
      const stops=b.stops.slice();stops.splice(index,1);
      if(delta)stops.splice(index+delta,0,stop);
      flow.replace({...b,stops});
     }
     if(index)controls.append(action("ArrowUp","Move up",/** Move this stop earlier. */ ()=>move(-1)));
     if(index<items.length-1)controls.append(action("ArrowDown","Move down",/** Move this stop later. */ ()=>move(1)));
     controls.append(action("PenLine","Edit",/** Annotate a visit independently of its location. */ async()=>{
      const text=await AppUI.ask("Note",stop.text);if(text!==null){const next=structuredClone(b);next.stops[index].text=text;flow.replace(next);}
     }));
     if(items.length>1)controls.append(action("Minus","Remove",/** Detach this stop only. */ ()=>move(0)));
     item.append(controls);
    }
    body.append(item);
   }
   if(items.length<100)add("MapPinPlus","Add stop",/** Join the existing stop and a chosen point into one route. */ async()=>{
    const id=await pickPoint(ctx);if(id)flow.replace({type:"route",label:b.label||"",stops:[...items,{id,text:""}]});
   });
   if(b.type==="route")add("Type","Title",edit);
   else add("Replace","Replace",/** Retarget this occurrence. */ async()=>{const id=await pickPoint(ctx);if(id)flow.replace({type:"point",point_id:id});});
   return;
  }
  if(b.type==="formula"){
   const out=E("output");let value;
   try{value=calculate(b.text)+(b.unit?" "+b.unit:"");}catch{value="…";}
   out.textContent=b.text+" = "+value;body.append(out);
   add("Copy","Copy",/** Copy the result and unit. */ ()=>navigator.clipboard.writeText(value));
   add("Snowflake","Make independent copy",/** Replace the formula with a fixed result. */ ()=>flow.replace({type:"text",runs:[{text:value,marks:[]}]}));
  }else if(b.type==="contact"){
   if(b.phone){
    body.append(E("p",b.phone));
    add("Phone","Call",/** Open the system dialer. */ ()=>open("tel:"+b.phone));
    add("MessageSquare","Message",/** Compose without automatically sending. */ ()=>open("sms:"+b.phone));
   }
   if(b.email){body.append(E("p",b.email));add("Mail","Email",/** Address a message to this one recipient. */ ()=>open("mailto:"+b.email));}
   add("Copy","Copy",/** Copy only explicitly stored communication details. */ ()=>navigator.clipboard.writeText([b.phone,b.email].filter(Boolean).join("\n")));
  }else if(b.type==="event"){
   body.append(E("p",new Date(b.start).toLocaleString()+" – "+new Date(b.end).toLocaleString()),E("small",[b.place,b.zone].filter(Boolean).join(" · ")));
   add("CalendarPlus","Add to calendar",/** Initiate calendar export on request only. */ ()=>calendar(b));
   if(b.place)add("Map","Map",/** Encode the venue as a map search. */ ()=>open("geo:0,0?q="+encodeURIComponent(b.place)));
   if(ctx.request)add("Bell","Reminder",/** Use the normal reminder confirmation. */ ()=>flow.remind(b.label,b.start));
  }else if(b.type==="source"){
   body.prepend(E("blockquote",b.text));
   if(b.destination)add("Link","Link",/** Inspect the citation source. */ ()=>inspect(b.destination));
   add("Copy","Copy",/** Include attribution only in the explicit citation copy. */ ()=>navigator.clipboard.writeText([b.text,b.label,b.destination].filter(Boolean).join("\n")));
  }else if(b.type==="sketch"){
   body.append(ink(b.strokes));
   add("PenTool","Draw",/** Continue editing this sketch. */ async()=>{const v=await draw(b);if(v)flow.replace(v);});
  }else if(["document","attachment"].includes(b.type)){
   const asset=ctx.asset(b.asset);
   if(b.page)body.append(E("small"," · "+tr("Page")+" "+b.page));
   if(b.text)body.append(E("blockquote",b.text));
   if(asset?.data)add("Eye","Preview",/** Keep file contents inert and bounded, even when mislabeled. */ ()=>{
    const data=bytes(asset);
    return sheet("Preview",/** Show metadata and a plain-text sample only for recognized text extensions. */ parent=>{
     parent.append(E("strong",b.label),E("small",data.length.toLocaleString()+" B"));
     if(/\.(?:txt|csv|md|tsv|log|json)$/i.test(b.label)){
      const sample=E("pre",new TextDecoder().decode(data.subarray(0,16384)));sample.style.whiteSpace="pre-wrap";parent.append(sample);
     }
    });
   });
   if(b.type==="document")add("Quote","Quote",/** Keep the page in the citation. */ ()=>flow.insert({type:"source",text:b.text,label:b.label+" · "+b.page}));
   add("Download","Download",/** Use the platform save picker for opaque data. */ ()=>AppUI.download(new Blob([bytes(asset)],{type:"application/octet-stream"}),b.label));
   add("Replace","Replace",/** Replace this occurrence, preserving stored revisions. */ async()=>{const next=await attach(b,ctx);if(next)flow.replace(next);});
  }
  add("PenLine","Edit",edit);
 }
 return {types,symbols,commands,aliases,paint,caption,action,icon,install,identify,surface,destination,inspect,open,linkSheet,create,render,fields,update,pickPoint,calculate};
})();
