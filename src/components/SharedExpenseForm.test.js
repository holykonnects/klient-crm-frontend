import React, { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import SharedExpenseForm from "./SharedExpenseForm";

test.each(["equal", "custom"])("%s split keeps one Particular and records Details per cost sheet", async (mode) => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host), ref = createRef();
  const onSave = jest.fn(async () => {});
  const options = [
    { id: "CS-1", label: "Andheri", row: { "Linked Entity Name": "Andheri", Owner: "Supervisor" } },
    { id: "CS-2", label: "Pune", row: { "Linked Entity Name": "Pune", Owner: "Supervisor" } },
  ];
  const validation = { heads: ["Travel"], subcategories: { Travel: ["Local"] }, paymentStatus: ["Paid"] };
  const get = label => host.querySelector(`[aria-label="${label}"]`);
  const inputByLabel = text => {
    const label = [...host.querySelectorAll("label")].find(l => l.textContent.trim().startsWith(text));
    return label ? document.getElementById(label.htmlFor) : null;
  };
  const edit = (input, value) => act(() => { input.focus();input.value = value;Simulate.change(input); });
  const button = text => [...host.querySelectorAll("button")].find(b => b.textContent === text);
  const select = (label, option) => {
    const node = host.querySelector(`[role="combobox"][aria-labelledby^="shared-expense-${label}-label"]`);
    act(() => Simulate.mouseDown(node, { button: 0 }));
    const choice = [...document.querySelectorAll('[role="option"]')].find(x => x.textContent === option);
    expect(choice).toBeTruthy();
    act(() => Simulate.click(choice));
  };
  jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x:10,y:10,width:300,height:36,top:10,left:10,bottom:46,right:310 });
  const oldCrypto = global.crypto;
  global.crypto = { randomUUID:() => "00000000-0000-4000-8000-000000000004" };
  try {
    await act(async () => root.render(<SharedExpenseForm ref={ref} options={options} validation={validation} onSave={onSave} busy={false} />));
    edit(inputByLabel("Person / paid to"), "Supervisor");
    select("Head-Name", "Travel");
    select("Payment-Status", "Paid");
    edit(inputByLabel("Particular"), "Site supervisor travel");
    edit(inputByLabel("Total expense incl. GST"), "482.33");
    const search = inputByLabel("Search sites");
    edit(search,"Andheri");
    act(() => Simulate.click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent.includes("Andheri"))));
    edit(search,"Pune");
    act(() => Simulate.click([...document.querySelectorAll('[role="option"]')].find(el=>el.textContent.includes("Pune"))));
    edit(get("Details for CS-1"),"Andheri taxi");
    edit(get("Details for CS-2"),"Pune site visit");
    expect(inputByLabel("Particular").value).toBe("Site supervisor travel");
    expect(get("Amount for CS-1").textContent).toContain("241.17");
    expect(get("Amount for CS-2").textContent).toContain("241.16");
    act(() => button("Custom amount").click());
    expect(get("Details for CS-1").value).toBe("Andheri taxi");
    expect(get("Details for CS-2").value).toBe("Pune site visit");
    edit(get("Share of CS-1"),"125.55");
    edit(get("Share of CS-2"),"355.78");
    if (mode === "custom") {
      await act(async () => ref.current.submit());
      expect(onSave).not.toHaveBeenCalled();
      expect(host.textContent).toMatch(/add up exactly/);
    }
    edit(get("Share of CS-2"),"356.78");
    if (mode === "equal") act(() => button("Equal split").click());
    expect(get("Details for CS-1").value).toBe("Andheri taxi");
    expect(get("Details for CS-2").value).toBe("Pune site visit");
    expect(inputByLabel("Particular").value).toBe("Site supervisor travel");
    expect(inputByLabel("Total expense incl. GST").value).toBe("482.33");
    await act(async () => ref.current.submit());
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      splitMode:mode, expense:expect.objectContaining({"Expense Paid To":"Supervisor",Particular:"Site supervisor travel","Total Amount":"482.33"}),
      allocations:[{costSheetId:"CS-1",details:"Andheri taxi",amount:"125.55"},{costSheetId:"CS-2",details:"Pune site visit",amount:"356.78"}]
    }));
  } finally {
    act(() => root.unmount());host.remove();jest.restoreAllMocks();
    if (oldCrypto) global.crypto=oldCrypto; else delete global.crypto;
    delete global.IS_REACT_ACT_ENVIRONMENT;
  }
});
