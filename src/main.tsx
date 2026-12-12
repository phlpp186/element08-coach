import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { AuthProvider } from "./lib/supabase/AuthProvider";

// Dev-only visual harness, reached at ?preview=blockstrip. Never in a build:
// import.meta.env.DEV is false in production, so the branch is dropped.
const previewName =
  import.meta.env.DEV && new URLSearchParams(location.search).get("preview");

if (previewName === "cycle") {
  void import("./dev/CyclePreview").then(({ CyclePreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <CyclePreview />
      </StrictMode>,
    );
  });
} else if (previewName === "connection") {
  void import("./dev/ConnectionPreview").then(({ ConnectionPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <ConnectionPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "billing") {
  void import("./dev/BillingPreview").then(({ BillingPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BillingPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "blockstrip") {
  void import("./dev/BlockStripPreview").then(({ BlockStripPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BlockStripPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "templates") {
  void import("./dev/TemplatePickerPreview").then(
    ({ TemplatePickerPreview }) => {
      createRoot(document.getElementById("root")!).render(
        <StrictMode>
          <TemplatePickerPreview />
        </StrictMode>,
      );
    },
  );
} else if (previewName === "templateeditor") {
  void import("./dev/TemplateEditorPreview").then(
    ({ TemplateEditorPreview }) => {
      createRoot(document.getElementById("root")!).render(
        <StrictMode>
          <TemplateEditorPreview />
        </StrictMode>,
      );
    },
  );
} else if (previewName === "weekplanner") {
  void import("./dev/WeekPlannerPreview").then(({ WeekPlannerPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <WeekPlannerPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "assignmenu") {
  void import("./dev/AssignMenuPreview").then(({ AssignMenuPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <AssignMenuPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "measure") {
  void import("./dev/MeasurePreview").then(({ MeasurePreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <MeasurePreview />
      </StrictMode>,
    );
  });
} else if (previewName === "attachednotes") {
  void import("./dev/AttachedNotesPreview").then(({ AttachedNotesPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <AttachedNotesPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "bell") {
  void import("./dev/BellPreview").then(({ BellPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BellPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "notdone") {
  void import("./dev/NotDonePreview").then(({ NotDonePreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <NotDonePreview />
      </StrictMode>,
    );
  });
} else if (previewName === "activity") {
  void import("./dev/ActivityPreview").then(({ ActivityPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <ActivityPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "overview") {
  void import("./dev/OverviewPreview").then(({ OverviewPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <OverviewPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "block") {
  void import("./dev/BlockEditorPreview").then(({ BlockEditorPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <BlockEditorPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "planstrip") {
  void import("./dev/PlanStripPreview").then(({ PlanStripPreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <PlanStripPreview />
      </StrictMode>,
    );
  });
} else if (previewName === "pooltrace") {
  void import("./dev/PoolTracePreview").then(({ PoolTracePreview }) => {
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <PoolTracePreview />
      </StrictMode>,
    );
  });
} else {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <AuthProvider>
        <App />
      </AuthProvider>
    </StrictMode>,
  );
}
