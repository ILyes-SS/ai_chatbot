import React from "react";
import CreateProjectButton from "./CreateProjectButton";
import ProjectList from "./ProjectList";

export default function ProjectsPage() {
  return (
    <div className="min-h-screen bg-surface p-8 pt-16 md:pt-8 md:p-12 lg:px-24 w-full">
      <div className="max-w-5xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl max-sm:text-2xl font-bold text-on-surface tracking-tight">Projects</h1>
          <CreateProjectButton />
        </div>

        <ProjectList />
      </div>
    </div>
  );
}
