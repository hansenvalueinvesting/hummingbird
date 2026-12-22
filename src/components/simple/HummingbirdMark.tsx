import React from "react";

/** The logo mark, in the text colour. Source: `docs/mark.svg`. */
export const HummingbirdMark: React.FC<{ className?: string }> = ({
  className,
}) => (
  <svg
    viewBox="90 90 860 780"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M934 326L704 366C690 300 600 276 545 326C500 368 505 430 470 500C425 590 345 690 250 850C470 740 690 640 706 424Z" />
    <path d="M480 440C330 440 170 330 110 130C310 150 450 210 530 300C500 340 488 390 480 440Z" />
  </svg>
);
