import { fireEvent, screen, within } from "@testing-library/react";

import { api, ApiError } from "@/lib/api";
import type { RubricForm } from "@/lib/types";
import { job, rubric } from "@/test/fixtures";
import { renderApp } from "@/test/render";

describe("job ad", () => {
  it("keeps the demo ad fixed and drafts the rubric for free", async () => {
    vi.spyOn(api, "job")
      .mockResolvedValueOnce(job({ has_rubric: false, history: [] }))
      .mockResolvedValue(job());
    const setAd = vi.spyOn(api, "setAd");
    const extract = vi.spyOn(api, "extractRubric").mockResolvedValue({
      job: {
        id: "job-1",
        company: "Fjord Grocery",
        title: "Senior Data Scientist",
        ad_text: "",
        rubric: rubric(),
        reveal_quota: 5,
        vacancies: 1,
        created_at: "2026-11-01T10:00:00Z",
      },
      dropped: [],
    });
    vi.spyOn(api, "rubric").mockResolvedValue(rubric());
    const { user, location } = renderApp("/jobs/fjord-grocery/ad");

    expect(
      await screen.findByText("This is the Fjord Grocery demo"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Ad")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Job title")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Draft the rubric" }));
    expect(setAd).not.toHaveBeenCalled();
    expect(extract).toHaveBeenCalledWith("fjord-grocery");
    expect(
      await screen.findByRole("heading", { name: "Rubric" }),
    ).toBeInTheDocument();
    expect(location()).toBe("/jobs/fjord-grocery/rubric");
  });

  it("saves an edited ad before drafting", async () => {
    const empty = job({
      name: "analyst",
      demo: false,
      ad: { ad: "", company: null, title: null, vacancies: 1 },
      has_rubric: false,
      history: [],
    });
    vi.spyOn(api, "job").mockResolvedValue(empty);
    const setAd = vi.spyOn(api, "setAd").mockResolvedValue(empty);
    vi.spyOn(api, "extractRubric").mockRejectedValue(
      new ApiError(403, "Paid API calls are disabled."),
    );
    const { user } = renderApp("/jobs/analyst/ad");

    const draft = await screen.findByRole("button", {
      name: "Draft the rubric",
    });
    expect(draft).toBeDisabled();
    expect(draft).toHaveAccessibleDescription("Paste the job ad first");
    await user.type(screen.getByLabelText("Ad"), "Analyst wanted in Oslo.");
    await user.type(screen.getByLabelText("Company"), "Acme");
    await user.click(draft);
    expect(setAd).toHaveBeenCalledWith("analyst", {
      ad: "Analyst wanted in Oslo.",
      company: "Acme",
      title: null,
      vacancies: 1,
      closes_on: null,
    });
    expect(
      await screen.findByText("Couldn't draft the rubric"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/paid calls are off on this server/),
    ).toBeInTheDocument();
  });

  it("saves the vacancies and closing date of a job that has a rubric, also for the demo", async () => {
    vi.spyOn(api, "job").mockResolvedValue(job());
    const setAd = vi.spyOn(api, "setAd").mockResolvedValue(job());
    const { user } = renderApp("/jobs/fjord-grocery/ad");

    const save = { name: "Save vacancies, salary and closing date" };
    const field = await screen.findByLabelText("Vacancies");
    expect(field).toHaveValue(1);
    expect(field).toBeEnabled();
    expect(screen.queryByRole("button", save)).toBeNull();
    await user.clear(field);
    await user.type(field, "3");
    await user.click(screen.getByRole("button", save));
    expect(setAd).toHaveBeenCalledWith("fjord-grocery", {
      ...job().ad,
      vacancies: 3,
      closes_on: null,
    });

    const closes = screen.getByLabelText("Closing date");
    expect(closes).toHaveValue("");
    fireEvent.change(closes, { target: { value: "2026-12-24" } });
    await user.click(screen.getByRole("button", save));
    expect(setAd).toHaveBeenLastCalledWith("fjord-grocery", {
      ...job().ad,
      vacancies: 3,
      closes_on: "2026-12-24",
    });

    await user.clear(field);
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByRole("button", { name: "Draft the rubric again" }),
    ).toBeDisabled();
  });

  it("adds and removes links for candidates, and checks their addresses", async () => {
    const link = { label: "The team", url: "https://example.com/team" };
    const withLink = job({ ad: { ...job().ad, links: [link] } });
    vi.spyOn(api, "job").mockResolvedValue(job());
    const setAd = vi.spyOn(api, "setAd").mockResolvedValue(withLink);
    const { user } = renderApp("/jobs/fjord-grocery/ad");

    await user.click(await screen.findByRole("button", { name: "Add a link" }));
    await user.type(screen.getByLabelText("Link 1 label"), link.label);
    await user.type(
      screen.getByLabelText("Link 1 address"),
      "javascript:alert(1)",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("starting with http");
    expect(
      screen.getByRole("button", { name: "Draft the rubric again" }),
    ).toBeDisabled();
    await user.clear(screen.getByLabelText("Link 1 address"));
    await user.type(screen.getByLabelText("Link 1 address"), link.url);
    await user.click(
      screen.getByRole("button", { name: "Save listing changes" }),
    );
    expect(setAd).toHaveBeenCalledWith("fjord-grocery", {
      ...job().ad,
      closes_on: null,
      links: [link],
    });

    await user.click(screen.getByRole("button", { name: "Remove link 1" }));
    expect(screen.queryByLabelText("Link 1 label")).toBeNull();
  });

  it("badges a job whose closing date has passed, linking to the ad", async () => {
    const summary = job({ demo: false });
    vi.spyOn(api, "job").mockResolvedValue({
      ...summary,
      ad: { ...summary.ad, closes_on: "2020-01-01" },
    });
    renderApp("/jobs/fjord-grocery/rubric");

    const badge = await screen.findByRole("link", {
      name: "Closed 1 Jan 2020",
    });
    expect(badge).toHaveAttribute("href", "/jobs/fjord-grocery/ad");
  });

  it("keeps the ad of a filled job as it is, and says why", async () => {
    vi.spyOn(api, "job").mockResolvedValue(
      job({ demo: false, filled_at: "2026-12-05T10:00:00" }),
    );
    renderApp("/jobs/fjord-grocery/ad");

    expect(
      await screen.findByText("The position is filled."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Ad")).toHaveAttribute("readonly");
    for (const label of [
      "Job title",
      "Company",
      "Vacancies",
      "Closing date",
      "Highest yearly salary",
      "Currency",
    ]) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    const draft = screen.getByRole("button", {
      name: "Draft the rubric again",
    });
    expect(draft).toBeDisabled();
    expect(draft).toHaveAccessibleDescription("The position is filled");
  });

  it("locks the rubric step until there is one", async () => {
    vi.spyOn(api, "job").mockResolvedValue(
      job({ has_rubric: false, history: [] }),
    );
    renderApp("/jobs/fjord-grocery/ad");
    const steps = await screen.findByRole("navigation", { name: "Job steps" });
    expect(within(steps).queryByRole("link", { name: /Rubric/ })).toBeNull();
  });
});

describe("rubric editor", () => {
  function openRubric(data = rubric()) {
    vi.spyOn(api, "job").mockResolvedValue(job());
    vi.spyOn(api, "rubric").mockResolvedValue(data);
    if (!vi.isMockFunction(api.skills))
      vi.spyOn(api, "skills").mockResolvedValue([]);
    return renderApp("/jobs/fjord-grocery/rubric");
  }

  it("shows the hard filters and criteria with the quotes from the ad", async () => {
    openRubric();
    expect(
      await screen.findByDisplayValue("Strong Python"),
    ).toBeInTheDocument();
    expect(screen.getByText("“Python and SQL required”")).toBeInTheDocument();
    expect(
      screen.getByText("Added by you: no quote from the ad."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Locations")).toHaveValue("Copenhagen");
    expect(screen.getByLabelText("Minimum years of experience")).toHaveValue(
      "4",
    );
    expect(screen.getByText("Version 1")).toBeInTheDocument();
    expect(screen.getByText("Draft")).toBeInTheDocument();
    const must = screen.getByRole("region", { name: "Must-haves" });
    expect(within(must).getByDisplayValue("Strong Python")).toBeInTheDocument();
    const nice = screen.getByRole("region", { name: "Nice-to-haves" });
    expect(
      within(nice).getByDisplayValue("Spark experience"),
    ).toBeInTheDocument();
  });

  it("shows the dot of a skill's category, also when typed as a synonym", async () => {
    vi.spyOn(api, "skills").mockResolvedValue([
      { name: "pytorch", category: "technology", synonyms: ["torch"] },
    ]);
    const { user } = openRubric();
    await screen.findByRole("heading", { name: "Rubric" });
    const input = (await screen.findAllByRole("textbox", { name: "Skill" }))[0];
    const dot = () => input.parentElement?.querySelector("[data-category]");
    await user.clear(input);
    expect(dot()).toBeNull();
    await user.type(input, "Torch");
    expect(dot()).toHaveAttribute("data-category", "technology");
    await user.type(input, " lightning");
    expect(dot()).toHaveAttribute("data-category", "other");
  });

  it("edges a skill criterion in its category's colour and names it, leaving experience plain", async () => {
    vi.spyOn(api, "skills").mockResolvedValue([
      { name: "python", category: "technology", synonyms: [] },
    ]);
    vi.spyOn(api, "trackRecord").mockResolvedValue([]);
    const { user } = openRubric();
    const description = await screen.findByDisplayValue("Strong Python");
    const card = description.closest('[data-slot="card"]') as HTMLElement;
    expect(await within(card).findByText("Technology")).toBeInTheDocument();
    expect(card).toHaveClass("border-l-4", "border-l-blue-500");

    const asks = screen.getByRole("radiogroup", {
      name: "What Strong Python asks for",
    });
    await user.click(within(asks).getByRole("radio", { name: "Experience" }));
    expect(card).not.toHaveClass("border-l-4");
    expect(within(card).queryByText("Technology")).toBeNull();
  });

  it("edits, removes and adds criteria, approves, and saves the whole form", async () => {
    const save = vi
      .spyOn(api, "saveRubric")
      .mockResolvedValue(
        rubric({ version: 2, approved_at: "2026-11-02T10:00:00Z" }),
      );
    const { user } = openRubric();

    const weight = await screen.findByRole("radiogroup", {
      name: "Weight of Strong Python",
    });
    await user.click(within(weight).getByRole("radio", { name: "3 medium" }));
    await user.click(
      screen.getByRole("button", { name: "Remove Spark experience" }),
    );
    expect(
      screen.getByRole("button", { name: "Keep Spark experience" }),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Add a nice-to-have" }),
    );
    await user.type(
      screen.getAllByPlaceholderText("What is asked for").at(-1)!,
      "Danish",
    );
    const years = screen.getByLabelText("Minimum years of experience");
    await user.clear(years);
    await user.type(years, "5y");
    await user.click(screen.getByLabelText(/I approve this rubric/));
    await user.click(screen.getByRole("button", { name: "Save and approve" }));

    const sent = save.mock.calls[0][1] as RubricForm;
    expect(sent.approve).toBe(true);
    expect(sent.company).toBe("Fjord Grocery");
    expect(sent.hard_filters.min_years_experience).toBe(5);
    expect(sent.criteria).toEqual([
      expect.objectContaining({
        id: "c-python",
        keep: true,
        weight: 3,
        min_level: 4,
      }),
      expect.objectContaining({ id: "c-spark", keep: false }),
      {
        id: null,
        keep: true,
        kind: "nice_to_have",
        description: "Danish",
        skill: null,
        min_level: null,
        weight: 3,
      },
    ]);
  });

  it("turns a criterion into an experience with years, and saves it without a skill", async () => {
    vi.spyOn(api, "trackRecord").mockResolvedValue([
      "banking",
      "people management",
    ]);
    const save = vi
      .spyOn(api, "saveRubric")
      .mockResolvedValue(rubric({ version: 2 }));
    const { user } = openRubric();
    const asks = await screen.findByRole("radiogroup", {
      name: "What Strong Python asks for",
    });
    await user.click(within(asks).getByRole("radio", { name: "Experience" }));
    await user.type(
      screen.getByRole("combobox", { name: "Experience" }),
      "bank",
    );
    await user.click(screen.getByRole("option", { name: /^banking/ }));
    await user.type(screen.getByLabelText("At least N years"), "3");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((save.mock.calls[0][1] as RubricForm).criteria[0]).toEqual(
      expect.objectContaining({
        experience: "banking",
        min_years: 3,
        skill: null,
        min_level: null,
      }),
    );
  });

  it("drops a new criterion outright when removed", async () => {
    const save = vi
      .spyOn(api, "saveRubric")
      .mockResolvedValue(rubric({ version: 2 }));
    const { user } = openRubric();
    await user.click(
      await screen.findByRole("button", { name: "Add a must-have" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Remove the new criterion" }),
    );
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect((save.mock.calls[0][1] as RubricForm).criteria).toHaveLength(2);
  });

  it("shows why a rubric could not be saved, such as a locked version", async () => {
    vi.spyOn(api, "saveRubric").mockRejectedValue(
      new ApiError(
        409,
        "Rubric version 1 was matched against, so it can no longer change.",
      ),
    );
    const { user } = openRubric();
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(
      await screen.findByText("Couldn't save the rubric"),
    ).toBeInTheDocument();
    expect(screen.getByText(/can no longer change/)).toBeInTheDocument();
  });

  it("shows the rubric of a filled job without letting it change", async () => {
    vi.spyOn(api, "job").mockResolvedValue(
      job({ filled_at: "2026-12-05T10:00:00" }),
    );
    vi.spyOn(api, "rubric").mockResolvedValue(rubric());
    vi.spyOn(api, "skills").mockResolvedValue([]);
    renderApp("/jobs/fjord-grocery/rubric");

    expect(
      await screen.findByText("The position is filled."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Job title")).toBeDisabled();
    for (const button of screen.getAllByRole("button", {
      name: /^(Add a|Remove)/,
    })) {
      expect(button).toBeDisabled();
    }
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: /I approve/ })).toBeNull();
  });

  it("points to the ad when there is no rubric yet", async () => {
    vi.spyOn(api, "job").mockResolvedValue(
      job({ has_rubric: false, history: [] }),
    );
    renderApp("/jobs/fjord-grocery/rubric");
    expect(await screen.findByText("No rubric yet")).toBeInTheDocument();
  });
});
