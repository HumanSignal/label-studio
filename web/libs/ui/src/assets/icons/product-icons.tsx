import { customIcon } from "./create-custom-icon";

export const LsHomeIcon = /* @__PURE__ */ customIcon(
  "LsHomeIcon",
  <>
    <path fillRule="evenodd" d="M3 10L12 3L21 10V18Q21 20 19 20H14V14H10V20H5Q3 20 3 18Z" />
    <rect x="10" y="14" width="4" height="6" rx="0" opacity="0.42" />
  </>,
);

export const LsInterfacesIcon = /* @__PURE__ */ customIcon(
  "LsInterfacesIcon",
  <>
    <path
      fillRule="evenodd"
      d="M2.6 7.6L11 2.4Q12 1.8 13 2.4L21.4 7.6Q22.1 8 21.4 8.55L13 13.7Q12 14.3 11 13.7L2.6 8.55Q1.9 8 2.6 7.6Z"
    />
    <path
      fillRule="evenodd"
      d="M2.75 12.4L5 11L11 14.65Q12 15.25 13 14.65L19 11L21.25 12.4Q22.1 12.95 21.25 13.5L13 18.45Q12 19.05 11 18.45L2.75 13.5Q1.9 12.95 2.75 12.4Z"
      opacity="0.51"
    />
    <path
      fillRule="evenodd"
      d="M3 17L5.1 15.75L11 19.3Q12 19.9 13 19.3L18.9 15.75L21 17Q21.85 17.5 21 18L13 22.7Q12 23.2 11 22.7L3 18Q2.15 17.5 3 17Z"
      opacity="0.27"
    />
  </>,
);

// Follow the HumanSignal mark from the solid lower-left tile to the lighter upper-right tile.
const projectTiles = (cutout: string) => (
  <>
    <path d="M6 6V5Q6 2 9 2H19Q22 2 22 5V15Q22 18 19 18H18V9Q18 6 15 6Z" opacity="0.42" />
    <path fillRule="evenodd" d={`M5 6H15Q18 6 18 9V19Q18 22 15 22H5Q2 22 2 19V9Q2 6 5 6Z ${cutout}`} />
  </>
);

export const LsProjectIcon = /* @__PURE__ */ customIcon(
  "LsProjectIcon",
  projectTiles("M5.5 18.5V13H7.5V16.5H11V18.5Z M14.5 9.5V15H12.5V11.5H9V9.5Z"),
);

export const LsWorkflowsIcon = /* @__PURE__ */ customIcon(
  "LsWorkflowsIcon",
  <>
    <path
      d="M6 12h3c2 0 3-1 3-3V8c0-2 1-3 3-3h2M9 12c2 0 3 1 3 3v1c0 2 1 3 3 3h2"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      opacity=".48"
    />
    <rect x="1" y="8" width="8" height="8" rx="2" />
    <rect x="16" y="1.5" width="7" height="7" rx="1.8" />
    <rect x="16" y="15.5" width="7" height="7" rx="1.8" />
  </>,
);

export const LsConnectionsIcon = /* @__PURE__ */ customIcon(
  "LsConnectionsIcon",
  <>
    <path
      d="M6 6L18 12L6 18Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity="0.42"
    />
    <circle cx="6" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="12" r="3" />
  </>,
);

export const LsPromptsIcon = /* @__PURE__ */ customIcon(
  "LsPromptsIcon",
  <path
    fillRule="evenodd"
    d="M6 3H18Q22 3 22 7V14Q22 18 18 18H12L6.6 21.6Q5.5 22.3 5.5 21V18Q2 17.7 2 14V7Q2 3 6 3Z M12 5C13 9.2 13.8 10 18 11C13.8 12 13 12.8 12 17C11 12.8 10.2 12 6 11C10.2 10 11 9.2 12 5Z"
  />,
);

export const LsAnalyticsIcon = /* @__PURE__ */ customIcon(
  "LsAnalyticsIcon",
  <>
    <rect x="3" y="11" width="4.6" height="9" rx="1" opacity="0.4" />
    <rect x="9.7" y="4" width="4.6" height="16" rx="1" />
    <rect x="16.4" y="8" width="4.6" height="12" rx="1" opacity="0.68" />
  </>,
);

export const LsLabelDistributionIcon = /* @__PURE__ */ customIcon(
  "LsLabelDistributionIcon",
  <>
    <path d="M3 3H18L21 5.5 18 8H3Q2 8 2 7V4Q2 3 3 3Z" />
    <path d="M3 10H10L13 12.5 10 15H3Q2 15 2 14V11Q2 10 3 10Z" opacity="0.42" />
    <path d="M3 17H14L17 19.5 14 22H3Q2 22 2 21V18Q2 17 3 17Z" opacity="0.7" />
  </>,
);

export const LsCoursesIcon = /* @__PURE__ */ customIcon(
  "LsCoursesIcon",
  <>
    <path
      fillRule="evenodd"
      d="M2 6.7Q2 5.2 3.6 5.4L8.5 6.3Q10.2 6.6 11 7.6V21L8.4 19.8L3.6 18.9Q2 18.6 2 17Z"
      opacity="0.42"
    />
    <path
      fillRule="evenodd"
      d="M22 6.7Q22 5.2 20.4 5.4L15.5 6.3Q13.8 6.6 13 7.6V21L15.6 19.8L20.4 18.9Q22 18.6 22 17Z"
    />
    <path fillRule="evenodd" d="M5 3H9V12L7 10.3L5 12Z" />
  </>,
);

export const LsLearnerIcon = /* @__PURE__ */ customIcon(
  "LsLearnerIcon",
  <>
    <circle cx="12" cy="5.3" r="3.7" />
    <path d="M2 10Q2 8.5 3.5 9L11 11.5V22L3.5 19.5Q2 19 2 17.5Z" opacity="0.42" />
    <path d="M22 10Q22 8.5 20.5 9L13 11.5V22L20.5 19.5Q22 19 22 17.5Z" />
  </>,
);

export const LsCourseEditorIcon = /* @__PURE__ */ customIcon(
  "LsCourseEditorIcon",
  <>
    <path d="M5 3H14L5.5 11.5 4 19 11.5 17.5 19 10V19Q19 22 16 22H5Q2 22 2 19V6Q2 3 5 3Z" opacity="0.42" />
    <path d="M7 12L15 4 19 8 11 16 6 17Z M16.2 2.8 17.2 1.8Q18.5 .5 19.8 1.8L21.2 3.2Q22.5 4.5 21.2 5.8L20.2 6.8Z" />
  </>,
);

export const LsDuplicateCourseIcon = /* @__PURE__ */ customIcon(
  "LsDuplicateCourseIcon",
  <>
    <path d="M7 6V5Q7 2 10 2H19Q22 2 22 5V15Q22 18 19 18H18V9Q18 6 15 6Z" opacity="0.42" />
    <path
      d="M5 6H15Q18 6 18 9V22H5Q2 22 2 19V9Q2 6 5 6Z M7 6V15L10 13 13 15V6Z M5 18Q3 19 5 20H16V18Z"
      fillRule="evenodd"
    />
  </>,
);

export const LsPeopleIcon = /* @__PURE__ */ customIcon(
  "LsPeopleIcon",
  <>
    <g transform="translate(8.8 12.6) scale(0.86) translate(-12 -12)">
      <circle cx="12" cy="7.5" r="4.1" />
      <path fillRule="evenodd" d="M3 20Q3.3 13.3 12 13.3Q20.7 13.3 21 20Z" opacity="0.55" />
    </g>
    <path
      fillRule="evenodd"
      d="M13 5Q20 4 19 9Q18 12 14 11Q16 8 13 5ZM15 13Q22 13 22 19H18Q18 16 15 13Z"
      opacity="0.48"
    />
  </>,
);

export const LsProfileIcon = /* @__PURE__ */ customIcon(
  "LsProfileIcon",
  <>
    <circle cx="12" cy="12" r="8.3" fill="none" stroke="currentColor" strokeWidth="2.1" />
    <g transform="translate(12 12.5) scale(0.73) translate(-12 -12)">
      <circle cx="12" cy="7.5" r="4.1" />
      <path fillRule="evenodd" d="M3 20Q3.3 13.3 12 13.3Q20.7 13.3 21 20Z" opacity="0.42" />
    </g>
  </>,
);

export const LsSkillsIcon = /* @__PURE__ */ customIcon(
  "LsSkillsIcon",
  <>
    <path
      opacity=".48"
      d="M5.6 15.6 3 22l4.1-1 2.3 2.5 1.55-5.2a9 9 0 0 1-5.35-2.7ZM18.4 15.6 21 22l-4.1-1-2.3 2.5-1.55-5.2a9 9 0 0 0 5.35-2.7Z"
    />
    <path
      fillRule="evenodd"
      d="M12 1a8 8 0 1 1 0 16 8 8 0 0 1 0-16ZM12 4 13.5 7.2 17 7.7 14.5 10.2 15.1 13.65 12 12 8.9 13.65 9.5 10.2 7 7.7 10.5 7.2Z"
    />
  </>,
);

export const LsLogOutIcon = /* @__PURE__ */ customIcon(
  "LsLogOutIcon",
  <>
    <path
      d="M5 3h8a2 2 0 0 1 2 2v3H9a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h6v3a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Z"
      opacity=".42"
    />
    <path d="M9 10.5h8L14.5 8l2-2L22.5 12l-6 6-2-2 2.5-2.5H9Z" />
  </>,
);

export const LsBillingIcon = /* @__PURE__ */ customIcon(
  "LsBillingIcon",
  <>
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.1" />
    <path
      d="M15 8H11C8 8 8 12 11 12H13C16 12 16 16 13 16H9M12 6V8M12 16V18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
  </>,
);

export const LsPreviewIcon = /* @__PURE__ */ customIcon(
  "LsPreviewIcon",
  <>
    <path
      fillRule="evenodd"
      d="M4 3h13a3 3 0 0 1 3 3v3.7a11 11 0 0 0-5-1.2c-4.7 0-8.3 3-10.5 6.5L4 16l1.7 2.5H4a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM4 5a1 1 0 0 0 0 2h5a1 1 0 0 0 0-2Z"
      opacity="0.42"
    />
    <path fillRule="evenodd" d="M6.5 16Q15 4 23.5 16Q15 28 6.5 16ZM11.5 16a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0" />
    <circle cx="15" cy="16" r="1.75" />
  </>,
);

export const LsDataIOIcon = /* @__PURE__ */ customIcon(
  "LsDataIOIcon",
  <>
    <rect x="9" y="2" width="13" height="20" rx="3" opacity=".36" />
    <path d="M2 6H13L11 4 13 2 18.4 7.4 13 12.8 11 10.8 13 8.8H2ZM18 15.2H7L9 13.2 7 11.2 1.6 16.6 7 22 9 20 7 18H18Z" />
  </>,
);

export const LsCodeIcon = /* @__PURE__ */ customIcon(
  "LsCodeIcon",
  <path
    d="M8 7L3 12L8 17M16 7L21 12L16 17"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinejoin="round"
    strokeLinecap="round"
  />,
);

export const LsSavedTemplateIcon = /* @__PURE__ */ customIcon(
  "LsSavedTemplateIcon",
  <>
    <path fillRule="evenodd" d="M6 6V5Q6 2 9 2H19Q22 2 22 5V15Q22 18 19 18H18V9Q18 6 15 6Z" opacity="0.42" />
    <path
      fillRule="evenodd"
      d="M5 6H15Q18 6 18 9V19Q18 22 15 22H5Q2 22 2 19V9Q2 6 5 6Z M6.5 9H13.5V18.8L10 16.4L6.5 18.8Z"
    />
  </>,
);

export const LsConsensusIcon = /* @__PURE__ */ customIcon(
  "LsConsensusIcon",
  <>
    <circle cx="12" cy="8" r="6.6" opacity="0.26" />
    <circle cx="7.9" cy="15" r="6.6" opacity="0.26" />
    <circle cx="16.1" cy="15" r="6.6" opacity="0.26" />
    <path
      d="M8.25 12L10.85 14.55L16 9.4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.5"
    />
  </>,
);

const metricTile = <rect width="24" height="24" rx="5" opacity="0.18" />;

const reviewThumb = (
  <>
    {metricTile}
    <rect x="4" y="10" width="3" height="9" rx="1" />
    <path d="M8.5 10 12 4.8C12.9 3.4 15 4.2 14.7 6.2L14.2 9H18C19.5 9 20.4 10.1 20 11.7L18.8 17C18.5 18.3 17.6 19 16.2 19H8.5Z" />
  </>
);

export const LsReviewAcceptedIcon = /* @__PURE__ */ customIcon("LsReviewAcceptedIcon", reviewThumb);
export const LsReviewRejectedIcon = /* @__PURE__ */ customIcon(
  "LsReviewRejectedIcon",
  <g transform="rotate(180 12 12)">{reviewThumb}</g>,
);

export const LsWorkspaceIcon = /* @__PURE__ */ customIcon(
  "LsWorkspaceIcon",
  <>
    <path d="M2 11V6a2.5 2.5 0 0 1 2.5-2.5h4.4c.8 0 1.4.3 2 .9L12.5 6h7A2.5 2.5 0 0 1 22 8.5V11Z" opacity="0.48" />
    <path d="M2 9h20v9a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 18Z" />
  </>,
);

function versionCards(cutout: string) {
  return (
    <>
      <rect x="6" y="1" width="12" height="2" rx="1" opacity="0.36" />
      <rect x="4" y="4.2" width="16" height="2.1" rx="1.05" opacity="0.64" />
      <path
        fillRule="evenodd"
        d={`M5 7.5h14a3 3 0 0 1 3 3V19a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-8.5a3 3 0 0 1 3-3Z ${cutout}`}
      />
    </>
  );
}

export const LsVersionCurrentIcon = /* @__PURE__ */ customIcon(
  "LsVersionCurrentIcon",
  versionCards("M6.5 14.8 8.2 13.1 10.7 15.6 15.9 10.4 17.6 12.1 10.7 19Z"),
);
export const LsVersionIcon = /* @__PURE__ */ customIcon(
  "LsVersionIcon",
  versionCards("M7 11.5H17V13.7H7Z M7 16H14V18.2H7Z"),
);
export const LsVersionDraftIcon = /* @__PURE__ */ customIcon(
  "LsVersionDraftIcon",
  versionCards(
    "M7.8 19 8.3 16 13 11.3 15.5 13.8 10.8 18.5Z M14 10.3 14.6 9.7Q15.2 9.1 15.8 9.7L17.1 11Q17.7 11.6 17.1 12.2L16.5 12.8Z",
  ),
);

export const LsPairwiseIcon = /* @__PURE__ */ customIcon(
  "LsPairwiseIcon",
  <>
    <circle cx="8" cy="12" r="7" opacity="0.35" />
    <circle cx="16" cy="12" r="7" opacity="0.35" />
    <path fillRule="evenodd" d="M12 6.255A7 7 0 0 1 12 17.745A7 7 0 0 1 12 6.255Z" />
  </>,
);

export const LsCreateProjectIcon = /* @__PURE__ */ customIcon(
  "LsCreateProjectIcon",
  projectTiles("M9 9.5H11V13H14.5V15H11V18.5H9V15H5.5V13H9Z"),
);

export const LsQualityIcon = /* @__PURE__ */ customIcon(
  "LsQualityIcon",
  <>
    <path
      fillRule="evenodd"
      d="M2.552 19.023A10.7 10.7 0 0 1 3.925 6.980L6.943 9.604A6.699999999999999 6.699999999999999 0 0 0 6.084 17.145Z"
      opacity="0.32"
    />
    <path
      fillRule="evenodd"
      d="M5.122 5.803A10.7 10.7 0 0 1 17.350 4.734L15.350 8.198A6.699999999999999 6.699999999999999 0 0 0 7.693 8.868Z"
      opacity="0.58"
    />
    <path
      fillRule="evenodd"
      d="M18.734 5.685A10.7 10.7 0 0 1 21.448 19.023L17.916 17.145A6.699999999999999 6.699999999999999 0 0 0 16.216 8.793Z"
    />
    <path
      fillRule="evenodd"
      d="M10.3 12.2Q11.1 11.4 15.7 9.7Q16.5 9.4 16.2 10.2Q14.7 14.9 14 15.6A2.55 2.55 0 1 1 10.3 12.2Z"
    />
  </>,
);

export const LsDataManagerIcon = /* @__PURE__ */ customIcon(
  "LsDataManagerIcon",
  <>
    <rect x="2" y="3" width="20" height="4.5" rx="1.3" />
    <rect x="2" y="9.5" width="5" height="4.5" rx="1" />
    <rect x="9" y="9.5" width="13" height="4.5" rx="1" opacity="0.42" />
    <rect x="2" y="16" width="5" height="4.5" rx="1" />
    <rect x="9" y="16" width="13" height="4.5" rx="1" opacity="0.42" />
  </>,
);

export const LsReviewIcon = /* @__PURE__ */ customIcon(
  "LsReviewIcon",
  <>
    <path fillRule="evenodd" d="M4 4H18V9A8 8 0 0 0 9 18H4Z" opacity="0.17" />
    <path
      d="M4.5 17.5V4.5H17.5V8 M4.5 17.5H8"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      opacity="0.6"
    />
    <rect x="2.15" y="2.15" width="4.7" height="4.7" rx="1" />
    <rect x="15.15" y="2.15" width="4.7" height="4.7" rx="1" />
    <rect x="2.15" y="15.15" width="4.7" height="4.7" rx="1" />
    <path
      fillRule="evenodd"
      d="M10 15A5 5 0 1 0 20 15A5 5 0 1 0 10 15Z M12.35 15A2.65 2.65 0 1 0 17.65 15A2.65 2.65 0 1 0 12.35 15Z"
    />
    <path
      d="M18.1 18.1L21.3 21.3"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2.6"
    />
  </>,
);

export const LsModelIcon = /* @__PURE__ */ customIcon(
  "LsModelIcon",
  <>
    <path
      d="M5 6L12 12L19 6M5 18L12 12L19 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      opacity="0.55"
    />
    <rect x="2.5" y="3.5" width="5.0" height="5.0" rx="0.85" />
    <rect x="2.5" y="15.5" width="5.0" height="5.0" rx="0.85" />
    <rect x="16.5" y="3.5" width="5.0" height="5.0" rx="0.85" />
    <rect x="16.5" y="15.5" width="5.0" height="5.0" rx="0.85" />
    <rect x="9" y="9" width="6" height="6" rx="1" />
  </>,
);

export const LsWebhookIcon = /* @__PURE__ */ customIcon(
  "LsWebhookIcon",
  <>
    <g transform="rotate(0 12 13)">
      <path d="M15.85 5.7A3.85 3.85 0 1 0 10.07 9.33L5.94 16.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="5.94" cy="16.5" r="1.6" />
    </g>
    <g transform="rotate(120 12 13)">
      <path d="M15.85 5.7A3.85 3.85 0 1 0 10.07 9.33L5.94 16.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="5.94" cy="16.5" r="1.6" />
    </g>
    <g transform="rotate(240 12 13)" opacity=".52">
      <path d="M15.85 5.7A3.85 3.85 0 1 0 10.07 9.33L5.94 16.5" fill="none" stroke="currentColor" strokeWidth="2.4" />
      <circle cx="5.94" cy="16.5" r="1.6" />
    </g>
  </>,
);

export const LsSettingsSolidIcon = /* @__PURE__ */ customIcon(
  "LsSettingsSolidIcon",
  <path
    fillRule="evenodd"
    d="M10.55 2Q9.7 2 9.5 2.86L9.04 4.74Q8 5.14 6.99 5.92L5.07 5.37Q4.27 5.15 3.82 5.92L2.33 8.52Q1.9 9.26 2.56 9.9L4 11.23Q3.9 12 4 12.77L2.56 14.1Q1.9 14.74 2.33 15.48L3.82 18.08Q4.27 18.85 5.07 18.63L6.99 18.08Q8 18.86 9.04 19.26L9.5 21.14Q9.7 22 10.55 22H13.45Q14.3 22 14.5 21.14L14.96 19.26Q16 18.86 17.01 18.08L18.93 18.63Q19.73 18.85 20.18 18.08L21.67 15.48Q22.1 14.74 21.44 14.1L20 12.77Q20.1 12 20 11.23L21.44 9.9Q22.1 9.26 21.67 8.52L20.18 5.92Q19.73 5.15 18.93 5.37L17.01 5.92Q16 5.14 14.96 4.74L14.5 2.86Q14.3 2 13.45 2ZM7.85 12a4.15 4.15 0 1 0 8.3 0a4.15 4.15 0 1 0 -8.3 0Z"
  />,
);

export const LsDocumentIcon = /* @__PURE__ */ customIcon(
  "LsDocumentIcon",
  <path
    d="M5 3H14L19 8V21H5ZM9 10H13M9 14H15M9 17H14"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
    strokeLinecap="round"
  />,
);

export const LsWarningIcon = /* @__PURE__ */ customIcon(
  "LsWarningIcon",
  <>
    <path
      d="M3 18L11 4Q12 2.4 13 4L21 18Q21.8 19.8 20 19.8H4Q2.2 19.8 3 18Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinejoin="round"
      strokeLinecap="round"
    />
    <g transform="translate(12 13.5) scale(0.82) translate(-12 -12)">
      <path
        d="M12 8V12.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx="12" cy="16" r="1.25" />
    </g>
  </>,
);

export const LsCloudIcon = /* @__PURE__ */ customIcon(
  "LsCloudIcon",
  <>
    <path d="M7 19a5.7 5.7 0 0 1-.9-11.3A6.8 6.8 0 0 1 19 9.4 5 5 0 0 1 18 19Z" opacity="0.44" />
    <path d="M5.2 18.7a5.7 5.7 0 0 1 5.4-10 6.1 6.1 0 0 1 2.7 4.8A5 5 0 0 1 21 18c-.8.7-1.8 1-3 1H7q-1 0-1.8-.3Z" />
  </>,
);

export const LsPublishIcon = /* @__PURE__ */ customIcon(
  "LsPublishIcon",
  <>
    <circle cx="12" cy="12" r="3" />
    <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M7.5 7.5a6.36 6.36 0 0 0 0 9M16.5 7.5a6.36 6.36 0 0 1 0 9" />
      <path d="M4.6 4.6a10.47 10.47 0 0 0 0 14.8M19.4 4.6a10.47 10.47 0 0 1 0 14.8" opacity=".45" />
    </g>
  </>,
);

export const LsUnpublishIcon = /* @__PURE__ */ customIcon(
  "LsUnpublishIcon",
  <>
    <g fill="none" stroke="currentColor" strokeLinecap="round">
      <path strokeWidth="2.5" d="M5.85 10.4a6.36 6.36 0 0 0 1.65 6.1M16.5 7.5a6.36 6.36 0 0 1 1.65 6.1" />
      <path
        opacity=".45"
        strokeWidth="2.5"
        d="M2.7 7.2a10.47 10.47 0 0 0 1.9 12.2M19.4 4.6a10.47 10.47 0 0 1 1.9 12.2"
      />
      <path d="M3 3l18 18" strokeWidth="2.8" />
    </g>
    <circle cx="12" cy="12" r="3" />
  </>,
);

export const LsDuplicateProjectIcon = /* @__PURE__ */ customIcon(
  "LsDuplicateProjectIcon",
  <>
    <path
      opacity=".45"
      fillRule="evenodd"
      d="M11 3Q11 1 13 1H21Q23 1 23 3V11Q23 13 21 13H15V10.5Q15 9 13.5 9H11ZM20.6 3.4H16V5.5H18.5V8H20.6Z"
    />
    <path
      fillRule="evenodd"
      d="M3 10H12Q14 10 14 12V21Q14 23 12 23H3Q1 23 1 21V12Q1 10 3 10ZM3.5 20.5H8V18.5H5.5V16H3.5ZM11.5 12.5H7V14.5H9.5V17H11.5Z"
    />
    <path d="M1.2 7.9Q1.2 3 6 3V.8L9.8 4.4 6 8V5.6Q3.8 5.6 3.8 7.9Z" />
  </>,
);

export const LsDuplicateInterfaceIcon = /* @__PURE__ */ customIcon(
  "LsDuplicateInterfaceIcon",
  <>
    <path d="m1 8 9-5.5 5 3-9 5.5Z M1 12l2-1.2 3 1.8 9-5.5 2 1.2L6 15Z" opacity="0.46" />
    <path d="m6 14 9-5.4 8.5 5.1L14.6 19Z M6 18l2-1.2 6.6 3.9 6.9-4.2 2 1.2-8.9 5.4Z" />
  </>,
);

const transferTray = <path d="M2 14h4v3h12v-3h4v5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Z" opacity="0.46" />;
const transferArrow = <path d="M10.5 2h3v8l3.3-3.3 2 2L12 15.5 5.2 8.7l2-2 3.3 3.3Z" />;

export const LsExportIcon = /* @__PURE__ */ customIcon(
  "LsExportIcon",
  <>
    {transferTray}
    {transferArrow}
  </>,
);
export const LsImportIcon = /* @__PURE__ */ customIcon(
  "LsImportIcon",
  <>
    {transferTray}
    <g transform="rotate(180 12 8.75)">{transferArrow}</g>
  </>,
);

export const LsTaskCountIcon = /* @__PURE__ */ customIcon(
  "LsTaskCountIcon",
  <>
    {metricTile}
    <path d="M7 6V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v1Z" opacity="0.6" />
    <rect x="5" y="8" width="14" height="11.5" rx="2" />
  </>,
);

export const LsTasksCompletedIcon = /* @__PURE__ */ customIcon(
  "LsTasksCompletedIcon",
  <>
    {metricTile}
    <path
      fillRule="evenodd"
      d="M7 8h10a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z M7.6 14l1.5-1.5 2 2 4-4 1.5 1.5-5.5 5.5Z"
    />
    <rect x="7" y="4" width="10" height="2" rx="1" opacity="0.6" />
  </>,
);

export const LsSkippedIcon = /* @__PURE__ */ customIcon(
  "LsSkippedIcon",
  <>
    {metricTile}
    <path
      fillRule="evenodd"
      d="M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0Z M9 7.3 16.7 15A5.55 5.55 0 0 0 9 7.3Z M7.3 9A5.55 5.55 0 0 0 15 16.7Z"
    />
  </>,
);

export const LsGroundTruthIcon = /* @__PURE__ */ customIcon(
  "LsGroundTruthIcon",
  <>
    {metricTile}
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.9Z" />
  </>,
);

function commentTile(cutout: string) {
  return (
    <>
      {metricTile}
      <path
        fillRule="evenodd"
        d={`M7 5h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5l-5 3.5V17a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3Z ${cutout}`}
      />
    </>
  );
}

export const LsCommentsIcon = /* @__PURE__ */ customIcon(
  "LsCommentsIcon",
  commentTile("M7.5 8.3h9v2h-9Z M7.5 12h6v2h-6Z"),
);
export const LsUnresolvedCommentsIcon = /* @__PURE__ */ customIcon(
  "LsUnresolvedCommentsIcon",
  commentTile("M10.8 7h2.4v5h-2.4Z M10.7 14.4a1.3 1.3 0 1 0 2.6 0 1.3 1.3 0 1 0-2.6 0Z"),
);
