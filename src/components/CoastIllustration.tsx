export function CoastIllustration() {
  // 自制海岸示意，用于导入页和演示地图，没有真实地理坐标。
  return <svg className="coast-art" viewBox="0 0 400 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <pattern id="water-grid" width="38" height="38" patternUnits="userSpaceOnUse">
        <path d="M38 0H0V38" fill="none" stroke="#f7ffff" strokeOpacity=".22" />
      </pattern>
    </defs>
    <rect width="400" height="280" fill="#97ccd9" />
    <rect width="400" height="280" fill="url(#water-grid)" />
    <path d="M0 262c18-22 39-23 56-43 15-20 5-43 24-61 20-20 55-8 72-22 20-15 14-47 34-63 28-22 51 1 76-22 23-22 14-45 43-57H0z" fill="#cfedf0" stroke="#b6e0e5" strokeWidth="21"/>
    <path d="M0 262c18-22 39-23 56-43 15-20 5-43 24-61 20-20 55-8 72-22 20-15 14-47 34-63 28-22 51 1 76-22 23-22 14-45 43-57H0z" fill="#ecf2e6" stroke="#fdfff9" strokeWidth="3"/>
    <path d="M0 66l62 15 53-35 47-9 51-3 33-34M0 124l79-10 44-31 45 17 M11 3l43 61 8 17 17 33 10 37 M110 0l13 83 6 60M189 0l-27 37 11 52 M0 171l40-25 39-32 M0 226l55-18"
      stroke="#fbfdf9" strokeWidth="5" fill="none" />
    <path d="M0 66l62 15 53-35 47-9 51-3 33-34M0 124l79-10 44-31 45 17 M11 3l43 61 8 17 17 33 10 37 M110 0l13 83 6 60M189 0l-27 37 11 52 M0 171l40-25 39-32 M0 226l55-18"
      stroke="#cadad1" strokeWidth="1" fill="none" />
    <path d="M261 151c15-13 36-21 54-13 19 9 38 18 30 38-15 21-58 28-77 10-12-10-18-22-7-35z" fill="#daebe1" stroke="#f7fbef" strokeWidth="3"/>
    <path d="M350 73q14-11 27 0m-32 12q20-14 40 0m-217 125q14-11 28 0m-37 13q22-14 43 0" fill="none" stroke="#e4f7f7" strokeWidth="2"/>
  </svg>
}
