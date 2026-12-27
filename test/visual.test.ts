/*
 *  Power BI Visualizations
 *
 *  Copyright (c) Microsoft Corporation
 *  All rights reserved.
 *  MIT License
 *
 *  Permission is hereby granted, free of charge, to any person obtaining a copy
 *  of this software and associated documentation files (the ""Software""), to deal
 *  in the Software without restriction, including without limitation the rights
 *  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 *  copies of the Software, and to permit persons to whom the Software is
 *  furnished to do so, subject to the following conditions:
 *
 *  The above copyright notice and this permission notice shall be included in
 *  all copies or substantial portions of the Software.
 *
 *  THE SOFTWARE IS PROVIDED *AS IS*, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 *  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 *  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 *  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 *  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 *  THE SOFTWARE.
 */
import { select as d3Select } from "d3-selection";
import powerbiVisualsApi from "powerbi-visuals-api";
import { assertColorsMatch, d3Click, parseColorString, renderTimeout } from "powerbi-visuals-utils-testutils";

import { Calendar, CalendarFormat, CalendarFormattingSettings, WeekdayFormat } from "../src/calendars/calendar";
import { ITimelineCursorOverElement, ITimelineData } from "../src/dataInterfaces";
import { ITimelineDatePeriod, ITimelineDatePeriodBase } from "../src/datePeriod/datePeriod";
import { DatePeriodBase } from "../src/datePeriod/datePeriodBase";
import { CalendarISO8061 } from "../src/calendars/calendarISO8061";
import { Weekday } from "../src/calendars/weekday";

import { DayGranularity } from "../src/granularity/dayGranularity";
import { IGranularity } from "../src/granularity/granularity";
import { GranularityType } from "../src/granularity/granularityType";
import { MonthGranularity } from "../src/granularity/monthGranularity";
import { QuarterGranularity } from "../src/granularity/quarterGranularity";
import { WeekGranularity } from "../src/granularity/weekGranularity";
import { YearGranularity } from "../src/granularity/yearGranularity";

import { Utils } from "../src/utils";
import { areColorsEqual, getSolidColorStructuralObject } from "./helpers";
import { Timeline } from "../src/timeLine";
import { CellsSettingsCard } from '../src/timeLineSettingsModel';
import { GranularityMock } from "./granularityMock";
import { VisualBuilder } from "./visualBuilder";
import { VisualData } from "./visualData";


describe("Timeline", () => {
    let visualBuilder: VisualBuilder;
    let defaultDataViewBuilder: VisualData;
    let dataView: powerbiVisualsApi.DataView;

    beforeEach(() => {
        visualBuilder = new VisualBuilder(1000, 500);
        defaultDataViewBuilder = new VisualData();

        dataView = defaultDataViewBuilder.getDataView();
    });

    describe("DOM tests", () => {
        it("svg element created", () => expect(visualBuilder.mainElement).toBeDefined());

        it("test granularity update", (done) => {
            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.day,
                },
            };

            visualBuilder.update(dataView);

            renderTimeout(() => {
                const countOfDays: number = visualBuilder.cellRects.length;

                const countOfTextItems: number = visualBuilder
                    .mainElement
                    .querySelectorAll("g.mainArea > g")
                [4]
                    .querySelectorAll(".label > *")
                    .length;

                expect(countOfDays).toBe(dataView.categorical!.categories![0].values.length);
                expect(countOfTextItems).toBe(dataView.categorical!.categories![0].values.length);

                const cellRects: NodeListOf<SVGRectElement> = visualBuilder.cellRects
                const lastCell = cellRects[cellRects.length - 1];

                lastCell.dispatchEvent(new MouseEvent("click"));

                const selectedCellColor = parseColorString(getComputedStyle(lastCell).fill);
                const unselectedCellColor = parseColorString(getComputedStyle(cellRects[0]).fill);

                expect(selectedCellColor.R).not.toBe(unselectedCellColor.R);
                expect(selectedCellColor.G).not.toBe(unselectedCellColor.G);
                expect(selectedCellColor.B).not.toBe(unselectedCellColor.B);

                const cellHeightStr: string = cellRects[0].attributes.getNamedItem("height")!.value;
                const cellHeight: number = parseInt(cellHeightStr.replace("px", ""), 10);

                expect(cellHeight).toBeLessThan(60.1);
                expect(cellHeight).toBeGreaterThan(29.9);

                done();
            });
        });

        it("apply blank row data", (done) => {
            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.day,
                },
            };

            visualBuilder.update(dataView);

            renderTimeout(() => {
                dataView.categorical!.categories![0].values.push(null as unknown as string);

                visualBuilder.updateRenderTimeout(dataView, () => {
                    const countOfDays: number = visualBuilder
                        .cellRects
                        .length;

                    expect(countOfDays).toBe(dataView.categorical!.categories![0].values.length - 1);

                    done();
                });
            });
        });

        it("range header to contain 2016", (done) => {
            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.year,
                },
            };

            visualBuilder.update(dataView);

            renderTimeout(() => {
                // TimeRangeText check visibility when visual is small
                const textRangeText: string | null | undefined = visualBuilder.getRangeHeader()?.firstElementChild?.textContent

                expect(textRangeText).not.toBeNull();
                expect(textRangeText).not.toBeUndefined();
                expect(textRangeText!).toContain("2016");

                done();
            });
        });

        it("range text cut off with small screen size", (done) => {
            const builder: VisualBuilder = new VisualBuilder(300, 500);

            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.month,
                },
            };

            builder.update(dataView);

            renderTimeout(() => {
                builder.updateRenderTimeout(dataView, () => {
                    const rangeHeader = builder.getRangeHeader();
                    const textContent = rangeHeader?.textContent || "";
                    const indexOfDots = textContent.indexOf("...");

                    expect(indexOfDots !== -1).toBeTruthy();

                    done();
                });
            });
        });

        describe("selection should be cleared if user clicks to root element", () => {
            it("click clears selection", (done) => {
                dataView.metadata.objects = {
                    granularity: {
                        granularity: GranularityType.day,
                    },
                };

                visualBuilder.update(dataView);
                spyOn(visualBuilder.visualObject, "clearUserSelection");

                d3Click(visualBuilder.rootElement, 0, 0);

                renderTimeout(() => {
                    expect(visualBuilder.visualObject.clearUserSelection).toHaveBeenCalled();

                    done();
                })
            });
        });

        describe("granularity", () => {
            beforeEach((done) => {
                dataView.metadata.objects = {
                    granularity: {
                        granularity: GranularityType.month
                    },
                };

                visualBuilder.update(dataView);

                spyOn(visualBuilder.visualObject, "changeGranularity");
                spyOn(visualBuilder.visualObject, "selectPeriod");

                renderTimeout(() => {
                    done();
                });
            });

            it("click - event", () => {
                const periodSlicerSelectionRects = visualBuilder.periodSlicerSelectionRects;
                periodSlicerSelectionRects[0].dispatchEvent(new MouseEvent("click"));
                expectToCallSelectPeriod(GranularityType.year);
            });

            it("settings - event", () => {
                dataView.metadata.objects = {
                    granularity: {
                        granularity: GranularityType.day,
                    },
                };

                visualBuilder.update(dataView);
                expectToCallChangeGranularity(GranularityType.day);
            });

            it("click - event - with disabled year", () => {
                dataView.metadata.objects = {
                    granularity: {
                        granularityYearVisibility: false,
                    },
                };

                visualBuilder.update(dataView);

                const periodSlicerRectElements = visualBuilder.periodSlicerSelectionRects;
                periodSlicerRectElements[0].dispatchEvent(new MouseEvent("click"));

                expect(periodSlicerRectElements.length).toEqual(4);
                expectToCallSelectPeriod(GranularityType.quarter);
            });

            it("click - event - with disabled quarter", () => {
                dataView.metadata.objects = {
                    granularity: {
                        granularityQuarterVisibility: false,
                    },
                };

                visualBuilder.update(dataView);

                const periodSlicerRectElements = visualBuilder.periodSlicerSelectionRects;
                periodSlicerRectElements[1].dispatchEvent(new MouseEvent("click"));

                expect(periodSlicerRectElements.length).toEqual(4);
                expectToCallSelectPeriod(GranularityType.month);
            });

            it("click - event - with disabled year, quarter and month", () => {
                dataView.metadata.objects = {
                    granularity: {
                        granularityMonthVisibility: false,
                        granularityQuarterVisibility: false,
                        granularityYearVisibility: false,
                    },
                };

                visualBuilder.update(dataView);

                const periodSlicerRectElements = visualBuilder.periodSlicerSelectionRects;
                periodSlicerRectElements[1].dispatchEvent(new MouseEvent("click"));

                expect(periodSlicerRectElements.length).toEqual(2);
                expectToCallSelectPeriod(GranularityType.day);
            });

            it("click - impossible - all granularities are disabled", () => {
                dataView.metadata.objects = {
                    granularity: {
                        granularityDayVisibility: false,
                        granularityMonthVisibility: false,
                        granularityQuarterVisibility: false,
                        granularityWeekVisibility: false,
                        granularityYearVisibility: false,
                    },
                };

                visualBuilder.update(dataView);

                const periodSlicerRectElements = visualBuilder.periodSlicerSelectionRects;
                expect(periodSlicerRectElements.length).toEqual(0);
            });

            function expectToCallChangeGranularity(granularity: GranularityType): void {
                expect(visualBuilder.visualObject.changeGranularity)
                    .toHaveBeenCalledWith(granularity, jasmine.any(Date), jasmine.any(Date));
            }

            function expectToCallSelectPeriod(granularity: GranularityType): void {
                expect(visualBuilder.visualObject.selectPeriod)
                    .toHaveBeenCalledWith(granularity);
            }
        });
    });

    describe("selection", () => {
        it("selection should be recovered from the dataView after starting", () => {
            const startDate: Date = defaultDataViewBuilder.valuesCategory[0];
            const endDate: Date = defaultDataViewBuilder.valuesCategory[1];
            const datePeriod: DatePeriodBase = DatePeriodBase.CREATE(startDate, endDate);

            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.day,
                },
            };

            VisualBuilder.SET_DATE_PERIOD(dataView, datePeriod);

            // simulate filter restoring
            visualBuilder.setFilter(startDate, endDate);

            visualBuilder.updateFlushAllD3Transitions(dataView);

            const cellRects: NodeListOf<SVGRectElement> = visualBuilder.cellRects;

            for (let i: number = 0; i < cellRects.length; i++) {
                const fillColor: string = d3Select(cellRects[i]).attr("fill");

                assertColorsMatch(fillColor, CellsSettingsCard.UnselectedDefaultFillColor, i === 0);
            }
        });
    });

    describe("setValidCalendarSettings", () => {
        it("should return the first day of month when a value less than the first day of month", () => {
            checkCalendarSettings(-42, 1, 1);
        });

        it("should return the latest day of month when a value more than the latest day of month", () => {
            checkCalendarSettings(42, 1, 29);
        });

        it("should return the first day of month when a value less than the first day of month", () => {
            checkCalendarSettings(5, 5, 5);
        });

        function checkCalendarSettings(day: number, month: number, expectedDay: number): void {
            const calendarSettings: CalendarFormat = { day, month };

            const adjustedDay: number = Timeline.ADJUST_CALENDAR_DAY_SETTINGS(calendarSettings);

            expect(adjustedDay).toBe(expectedDay);
        }
    });

    describe("findCursorOverElement", () => {
        beforeEach((done) => {
            dataView.metadata.objects = {
                granularity: {
                    granularity: GranularityType.day,
                },
            };

            visualBuilder.update(dataView);

            renderTimeout(done);
        });

        it("-9999", () => {
            expectToCallFindCursorOverElement(-9999, 0);
        });

        it("9999", () => {
            expectToCallFindCursorOverElement(9999, 8);
        });

        it("120", () => {
            expectToCallFindCursorOverElement(120, 1);
        });

        it("220", () => {
            expectToCallFindCursorOverElement(220, 2);
        });

        function expectToCallFindCursorOverElement(x: number, expectedIndex: number): void {
            const cursorOverElement: ITimelineCursorOverElement = visualBuilder
                .visualObject
                .findCursorOverElement(x);

            expect(cursorOverElement).not.toBeNull();
            expect(cursorOverElement.index).toEqual(expectedIndex);
            expect(cursorOverElement.datapoint).not.toBeNull();
            expect(cursorOverElement.datapoint).not.toBeUndefined();
        }
    });

    describe("areVisualUpdateOptionsValid", () => {
        it("VisualUpdateOptions is valid", () => {
            expectToCallDatasetsChanged(dataView, true);
        });

        it("VisualUpdateOptions isn't valid", () => {
            expectToCallDatasetsChanged(defaultDataViewBuilder.getUnWorkableDataView(), false);
        });

        function expectToCallDatasetsChanged(
            dataViewObject: powerbiVisualsApi.DataView,
            expectedValue: boolean,
        ): void {
            const options: powerbiVisualsApi.extensibility.visual.VisualUpdateOptions = <powerbiVisualsApi.extensibility.visual.VisualUpdateOptions>(<unknown>{
                dataViews: [dataViewObject],
            });

            const areVisualUpdateOptionsValid: boolean = Timeline.ARE_VISUAL_UPDATE_OPTIONS_VALID(options);

            expect(areVisualUpdateOptionsValid).toEqual(expectedValue);
        }
    });

    describe("Format settings test", () => {
        function checkSelectedElement(
            granularity: GranularityType | string,
            expectedElementsAmount: number,
        ): void {
            dataView.metadata.objects!.granularity.granularity = granularity;

            visualBuilder.updateFlushAllD3Transitions(dataView);

            const selectedElements: Element[] = [];

            visualBuilder.cellRects
                .forEach((element: Element) => {
                    const fill: string = getComputedStyle(element).fill;

                    const fillColorParsed = parseColorString(fill);
                    const selectedFillColor = parseColorString(visualBuilder.visualPublic.visualSettings.cells.fillSelected.value.value);

                    if (fill !== "rgba(0, 0, 0, 0)" &&
                        fill !== Utils.DefaultCellColor &&
                        (selectedFillColor.R === fillColorParsed.R &&
                            selectedFillColor.G === fillColorParsed.G &&
                            selectedFillColor.B === fillColorParsed.B)) {
                        selectedElements.push(element);
                    }
                });

            expect(selectedElements.length).toEqual(expectedElementsAmount);
        }

        function checkSelectedElementIsLatestAvailable(
            granularity: string,
        ): void {
            dataView.metadata.objects!.granularity.granularity = granularity;

            visualBuilder.updateFlushAllD3Transitions(dataView);

            const selectedElements: SVGRectElement[] = [];
            const cells = visualBuilder.cellRects;
            const lastElement = cells[cells.length - 1];

            cells.forEach((element: SVGRectElement) => {
                const fill: string = getComputedStyle(element).fill;

                const fillColorParsed = parseColorString(fill);
                const selectedFillColor = parseColorString(visualBuilder.visualPublic.visualSettings.cells.fillSelected.value.value);

                if (fill !== "rgba(0, 0, 0, 0)" &&
                    fill !== Utils.DefaultCellColor &&
                    fillColorParsed.R === selectedFillColor.R &&
                    fillColorParsed.G === selectedFillColor.G &&
                    fillColorParsed.B === selectedFillColor.B) {
                    selectedElements.push(element);
                }
            });

            expect(selectedElements.length).toEqual(1);
            expect(selectedElements[0]).toEqual(lastElement);
        }

        describe("Range header", () => {
            beforeEach(() => {
                dataView.metadata.objects = {
                    rangeHeader: {
                        show: true,
                    },
                };
            });

            it("show", () => {
                visualBuilder.updateFlushAllD3Transitions(dataView);

                let rangeHeader: SVGTextElement | null = visualBuilder.getRangeHeader();
                expect(rangeHeader?.textContent).not.toBe("");

                (<any>(dataView.metadata.objects)).rangeHeader.show = false;
                visualBuilder.updateFlushAllD3Transitions(dataView);

                rangeHeader = visualBuilder.getRangeHeader();
                expect(rangeHeader).toBeNull();
            });

            it("font color", () => {
                const color: string = "#ABCDEF";

                (<any>(dataView.metadata.objects)).rangeHeader.fontColor = getSolidColorStructuralObject(color);

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const fill: string = getComputedStyle(visualBuilder.rangeHeaderText!).fill;
                assertColorsMatch(fill, color);
            });

            it("font size", () => {
                const fontSize: number = 22;
                const expectedFontSize: string = "29.3333px";

                (<any>(dataView.metadata.objects)).rangeHeader.textSize = fontSize;
                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(getComputedStyle(visualBuilder.rangeHeaderText!).fontSize).toBe(expectedFontSize);
            });
        });

        describe("Cells", () => {
            it("selected cell color", () => {
                const color: string = "#ABCDEF";

                dataView.metadata.objects = {
                    cells: {
                        fillSelected: getSolidColorStructuralObject(color),
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                visualBuilder.cellRects
                    .forEach((element: SVGRectElement) => {
                        const fill: string = getComputedStyle(element).fill;
                        assertColorsMatch(fill, color);
                    });
            });

            it("unselected cell color", () => {
                const color: string = "#ABCDEF";

                dataView.metadata.objects = {
                    cells: {
                        fillUnselected: getSolidColorStructuralObject(color),
                    },
                    granularity: {
                        granularity: GranularityType.day,
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const lastCell: SVGRectElement = visualBuilder.lastCellRect;

                lastCell.dispatchEvent(new MouseEvent("click"));

                visualBuilder.cellRects
                    .forEach((element: SVGRectElement) => {
                        const fill: string = getComputedStyle(element).fill;

                        assertColorsMatch(
                            fill,
                            color,
                            element === lastCell);
                    });
            });
        });

        describe("Granularity", () => {
            it("scale color", () => {
                const color: string = "#ABCDEF";

                dataView.metadata.objects = {
                    granularity: {
                        scaleColor: getSolidColorStructuralObject(color),
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                visualBuilder.timelineSlicer
                    .querySelectorAll("rect.timelineVertLine, text.periodSlicerGranularities, text.periodSlicerSelection")
                    .forEach((element: Element) => {
                        const fill: string = getComputedStyle(element).fill;
                        assertColorsMatch(fill, color);
                    });
            });

            it("slider color", () => {
                const color: string = "#ABCDEF";

                dataView.metadata.objects = {
                    granularity: {
                        sliderColor: getSolidColorStructuralObject(color),
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const strokeColor: string = visualBuilder.periodSlicer.style["stroke"];

                assertColorsMatch(strokeColor, color);
            });
        });

        describe("First day of week option", () => {
            const daySelection: boolean = true;
            const startDateRange: Date = new Date(2015, 0, 1);
            const weekFromStartRange: Date = new Date(2015, 0, 7);

            beforeEach(() => {
                visualBuilder = new VisualBuilder(1000, 500);
                defaultDataViewBuilder = new VisualData();
                defaultDataViewBuilder.setDateRange(startDateRange, weekFromStartRange);

                dataView = defaultDataViewBuilder.getDataView();
            });

            it("check calendar with default day of week - Sunday", () => {
                dataView.metadata.objects = {
                    granularity: {},
                    weekDay: {
                        day: Weekday.Sunday,
                        daySelection,
                    },
                };

                checkSelectedElement(GranularityType.week, 2);
            });

            it("check calendar with setted day of week - Tuesday", () => {
                dataView.metadata.objects = {
                    granularity: {},
                    weekDay: {
                        day: Weekday.Tuesday,
                        daySelection,
                    },
                };

                checkSelectedElement(GranularityType.week, 2);
            });

            it("check calendar getWeekPeriod function with day of week option off", () => {
                dataView.metadata.objects = {
                    granularity: {},
                    weekDay: {
                        daySelection: !daySelection,
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const visualCalendar: Calendar = visualBuilder.visualObject.calendar;

                let dates: any = visualCalendar.getWeekPeriod(new Date(2014, 0, 1));

                expect(<Date>(dates.startDate)).toEqual(new Date(2014, 0, 1));
                expect(<Date>(dates.endDate)).toEqual(new Date(2014, 0, 8));

                dates = visualCalendar.getWeekPeriod(new Date(2015, 0, 1));
                expect(<Date>(dates.startDate)).toEqual(new Date(2015, 0, 1));

                expect(<Date>(dates.endDate)).toEqual(new Date(2015, 0, 8));

                dates = visualCalendar.getWeekPeriod(new Date(2016, 0, 1));

                expect(<Date>(dates.startDate)).toEqual(new Date(2016, 0, 1));
                expect(<Date>(dates.endDate)).toEqual(new Date(2016, 0, 8));

                dates = visualCalendar.getWeekPeriod(new Date(2017, 0, 1));

                expect(<Date>(dates.startDate)).toEqual(new Date(2017, 0, 1));
                expect(<Date>(dates.endDate)).toEqual(new Date(2017, 0, 8));

                dates = visualCalendar.getWeekPeriod(new Date(2018, 0, 1));

                expect(<Date>(dates.startDate)).toEqual(new Date(2018, 0, 1));
                expect(<Date>(dates.endDate)).toEqual(new Date(2018, 0, 8));
            });

            it("check calendar with day of week option off", () => {
                visualBuilder = new VisualBuilder(1000, 500);
                defaultDataViewBuilder = new VisualData();
                defaultDataViewBuilder.setDateRange(new Date(2015, 0, 1), new Date(2016, 0, 12));
                dataView = defaultDataViewBuilder.getDataView();

                dataView.metadata.objects = {
                    granularity: {
                        granularity: GranularityType.week,
                    },
                    weekDay: {
                        daySelection: !daySelection,
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const periods: any[] = visualBuilder.visualObject.timelineData.currentGranularity!.getDatePeriods();
                expect(periods.length).toEqual(55);
                expect(<Date>(periods[0].startDate)).toEqual(new Date(2015, 0, 1));
                expect(<Date>(periods[53].startDate)).toEqual(new Date(2016, 0, 1));
            });
        });

        describe("Force selection", () => {

            it("disabled both -- possible to make user selection", () => {
                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        const currentDate: Date = new Date();
                        const startDateRange: Date = new Date(currentDate.getFullYear() - 1, 0, 1);
                        const endDateRange: Date = new Date(currentDate.getFullYear() + 1, 11, 31);
                        const color: string = "#ABCDEF";
                        const colorSel: string = "#AAAAAA";

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            cells: {
                                fillSelected: getSolidColorStructuralObject(colorSel),
                                fillUnselected: getSolidColorStructuralObject(color),
                            },
                            forceSelection: {
                                currentPeriod: false,
                                latestAvailableDate: false,
                            },
                            granularity: {},
                        };

                        visualBuilder.updateFlushAllD3Transitions(dataView);

                        const lastCell: SVGRectElement = visualBuilder.lastCellRect;

                        lastCell.dispatchEvent(new MouseEvent("click"));

                        const fill: string = getComputedStyle(lastCell).fill;
                        assertColorsMatch(
                            fill,
                            colorSel);
                    }
                }
            });

            it("user selection is allowed if forceSelection.currentPeriod is enabled", () => {
                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        const currentDate: Date = new Date();
                        const startDateRange: Date = new Date(currentDate.getFullYear() - 1, 0, 1);
                        const endDateRange: Date = new Date(currentDate.getFullYear() + 1, 11, 31);

                        const color: string = "#ABCDEF";
                        const selectedColor: string = "#AAAAAA";

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();

                        dataView.metadata.objects = {
                            cells: {
                                fillSelected: getSolidColorStructuralObject(selectedColor),
                                fillUnselected: getSolidColorStructuralObject(color),
                            },
                            forceSelection: {
                                currentPeriod: true,
                                latestAvailableDate: false,
                            },
                            granularity: {},
                        };

                        visualBuilder.updateFlushAllD3Transitions(dataView);

                        const lastCell: SVGRectElement = visualBuilder.lastCellRect;

                        lastCell.dispatchEvent(new MouseEvent("click"));

                        const lastCellFill: string = getComputedStyle(lastCell).fill;
                        assertColorsMatch(lastCellFill, selectedColor);
                    }
                }
            });

            it("user selection is allowed if forceSelection.latestAvailableDate is enabled", () => {
                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        const currentDate: Date = new Date();
                        const startDateRange: Date = new Date(currentDate.getFullYear() - 1, 0, 1);
                        const endDateRange: Date = new Date(currentDate.getFullYear() + 1, 11, 31);

                        const color: string = "#ABCDEF";
                        const selectedColor: string = "#AAAAAA";

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            cells: {
                                fillSelected: getSolidColorStructuralObject(selectedColor),
                                fillUnselected: getSolidColorStructuralObject(color),
                            },
                            forceSelection: {
                                currentPeriod: false,
                                latestAvailableDate: true,
                            },
                            granularity: {},
                        };

                        visualBuilder.updateFlushAllD3Transitions(dataView);

                        const firstCell: SVGRectElement = visualBuilder.lastCellRect;

                        firstCell.dispatchEvent(new MouseEvent("click"));

                        const firstCellFill: string = getComputedStyle(firstCell).fill;
                        assertColorsMatch(firstCellFill, selectedColor);
                    }
                }
            });

            it(`current period for 'week' granularity`, () => {
                // A week that crosses New Year is split into two cells, so pin "today" to mid-year
                jasmine.clock().install();
                jasmine.clock().mockDate(new Date(2025, 5, 18));

                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        const currentDate: Date = new Date();
                        const startDateRange: Date = new Date(currentDate.getFullYear(), 0, 1);
                        const endDateRange: Date = new Date(currentDate.getFullYear() + 1, 11, 31);

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            forceSelection: {
                                currentPeriod: true,
                            },
                            granularity: {},
                        };

                        checkSelectedElement(GranularityType.week, 1);
                    }
                }

                jasmine.clock().uninstall();
            });

            it(`current period out of data set for granularity`, () => {
                for (const granularity of Object.keys(GranularityType)) {
                    const granularityValue = +granularity;

                    if (!isNaN(granularityValue)) {
                        const startDateRange: Date = new Date(2010, 0, 1);
                        const endDateRange: Date = new Date(2011, 11, 31);

                        const amountOfDaysFromStart: number = 0;

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            forceSelection: {
                                currentPeriod: true,
                            },
                            granularity: {
                                granularity: granularityValue,
                            },
                        };

                        const startDateSelection: Date =
                            defaultDataViewBuilder.valuesCategory[amountOfDaysFromStart];

                        const monthOfEndDate: number = endDateRange.getMonth();
                        const monthOfStartDateSelection: number = startDateSelection.getMonth();

                        const amountOfDays: number = defaultDataViewBuilder.valuesCategory.length;
                        const amountOfYears = (amountOfDays - amountOfDaysFromStart) / 365;

                        const amountOfMonthsInYearsDiff: number = Math.ceil((amountOfYears - 1) * 12);
                        const amountOfMonthsThisYear: number = monthOfEndDate - monthOfStartDateSelection + 1;

                        const amountOfMonths: number = amountOfMonthsInYearsDiff + amountOfMonthsThisYear;

                        let expectedElementsAmount: number = 0;
                        switch (granularityValue) {
                            case GranularityType.year:
                                expectedElementsAmount = amountOfYears;
                                break;
                            case GranularityType.quarter:
                                expectedElementsAmount = amountOfMonths / 3;
                                break;
                            case GranularityType.month:
                                expectedElementsAmount = amountOfMonths;
                                break;
                            case GranularityType.week:
                                expectedElementsAmount = Math.ceil((amountOfDays - amountOfDaysFromStart) / 7) + 1;
                                break;
                            case GranularityType.day:
                                expectedElementsAmount = amountOfDays - amountOfDaysFromStart;
                                break;
                        }

                        checkSelectedElement(granularity, Math.ceil(expectedElementsAmount));
                    }
                }
            });

            it(`latest available period for granularity`, () => {
                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        const startDateRange: Date = new Date(2018, 0, 1);
                        const endDateRange: Date = new Date(2019, 11, 31);

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            forceSelection: {
                                latestAvailableDate: true,
                            },
                            granularity: {},
                        };

                        checkSelectedElementIsLatestAvailable(granularity);
                    }
                }
            });

            it(`latest available period and current period for granularity both for out of date range`, () => {
                for (const granularity of Object.keys(GranularityType)) {
                    if (isNaN(+granularity)) {
                        // can not find current date, so will be found last available date
                        const startDateRange: Date = new Date(2011, 0, 1);
                        const endDateRange: Date = new Date(2012, 11, 31);

                        defaultDataViewBuilder.setDateRange(startDateRange, endDateRange);

                        dataView = defaultDataViewBuilder.getDataView();
                        dataView.metadata.objects = {
                            forceSelection: {
                                currentPeriod: true,
                                latestAvailableDate: true,
                            },
                            granularity: {},
                        };

                        checkSelectedElementIsLatestAvailable(granularity);
                    }
                }
            });
        });

        describe("Labels", () => {
            beforeEach(() => {
                dataView.metadata.objects = {
                    labels: {
                        show: true,
                    },
                };
            });

            it("show", () => {
                visualBuilder.updateFlushAllD3Transitions(dataView);
                expect(visualBuilder.allLabels.length).toBeGreaterThan(0);

                (<any>(dataView.metadata.objects)).labels.show = false;

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.allLabels.length).toBe(0);
            });

            it("font color", () => {
                const color: string = "#ABCDEF";

                (<any>(dataView.metadata.objects)).labels.fontColor = getSolidColorStructuralObject(color);

                visualBuilder.updateFlushAllD3Transitions(dataView);

                visualBuilder.allLabels
                    .forEach((element: SVGTextElement) => {
                        const fill: string = getComputedStyle(element).fill;
                        assertColorsMatch(fill, color);
                    });
            });

            it("font size", () => {
                const fontSize: number = 22;
                const expectedFontSize: string = "29.3333px";

                (<any>(dataView.metadata.objects)).labels.textSize = fontSize;

                visualBuilder.updateFlushAllD3Transitions(dataView);
                visualBuilder.allLabels
                    .forEach((element: SVGTextElement) => {
                        const fontSize: string = element.style["font-size"];
                        expect(fontSize).toBe(expectedFontSize);
                    });
            });

            describe("selective toggling", () => {
                function updateAndBuildFormattingModel(): void {
                    visualBuilder.updateFlushAllD3Transitions(dataView);
                    visualBuilder.visualObject.getFormattingModel();
                }

                it("individual toggles are shown for higher granularities only", () => {
                    dataView.metadata.objects = {
                        labels: { show: true, displayAll: false },
                        granularity: { granularity: GranularityType.month },
                    };

                    updateAndBuildFormattingModel();

                    const labels = visualBuilder.visualObject.visualSettings.labels;

                    expect(labels.displayYears.visible).toBe(true);
                    expect(labels.displayQuarters.visible).toBe(true);
                    expect(labels.displayMonths.visible).toBe(false);
                    expect(labels.displayWeeks.visible).toBe(false);
                    expect(labels.displayDays.visible).toBe(false);
                });

                it("individual toggles are hidden when 'display all' is turned on", () => {
                    dataView.metadata.objects = {
                        labels: { show: true, displayAll: true },
                        granularity: { granularity: GranularityType.day },
                    };

                    updateAndBuildFormattingModel();

                    const labels = visualBuilder.visualObject.visualSettings.labels;

                    expect(labels.displayYears.visible).toBe(false);
                    expect(labels.displayQuarters.visible).toBe(false);
                    expect(labels.displayMonths.visible).toBe(false);
                    expect(labels.displayWeeks.visible).toBe(false);
                });

                it("individual toggles are shown when 'display all' is turned off", () => {
                    dataView.metadata.objects = {
                        labels: { show: true, displayAll: false },
                        granularity: { granularity: GranularityType.day },
                    };

                    updateAndBuildFormattingModel();

                    const labels = visualBuilder.visualObject.visualSettings.labels;

                    expect(labels.displayYears.visible).toBe(true);
                    expect(labels.displayQuarters.visible).toBe(true);
                    expect(labels.displayMonths.visible).toBe(true);
                    expect(labels.displayWeeks.visible).toBe(true);
                });

                it("visibility of individual toggles is recalculated after granularity change", () => {
                    dataView.metadata.objects = {
                        labels: { show: true, displayAll: false },
                        granularity: { granularity: GranularityType.day },
                    };

                    updateAndBuildFormattingModel();

                    expect(visualBuilder.visualObject.visualSettings.labels.displayWeeks.visible).toBe(true);

                    (<any>(dataView.metadata.objects)).granularity.granularity = GranularityType.year;

                    updateAndBuildFormattingModel();

                    const labels = visualBuilder.visualObject.visualSettings.labels;

                    expect(labels.displayYears.visible).toBe(false);
                    expect(labels.displayQuarters.visible).toBe(false);
                    expect(labels.displayMonths.visible).toBe(false);
                    expect(labels.displayWeeks.visible).toBe(false);
                    expect(labels.displayDays.visible).toBe(false);
                });

                it("renders only the selected higher granularity labels", () => {
                    dataView.metadata.objects = {
                        labels: {
                            show: true,
                            displayAll: false,
                            displayYears: true,
                            displayQuarters: false,
                        },
                        granularity: { granularity: GranularityType.month },
                    };

                    visualBuilder.updateFlushAllD3Transitions(dataView);

                    const labelGroups: NodeListOf<SVGGElement> = visualBuilder.mainElement.querySelectorAll("g.mainArea > g");

                    expect(labelGroups[0].querySelectorAll("text.label").length).toBeGreaterThan(0);
                    expect(labelGroups[1].querySelectorAll("text.label").length).toBe(0);
                });
            });
        });

        describe("Layout", () => {
            it("keeps the default layout when auto adjust is turned off", () => {
                dataView.metadata.objects = {
                    layout: { autoAdjust: false },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const rootElement: HTMLElement = visualBuilder.rootElement;

                expect(rootElement.classList.contains("autoAdjustedLayout")).toBe(false);
                expect(rootElement.style["padding-top"]).toBe("0px");
                expect(rootElement.style["padding-bottom"]).toBe("0px");
            });

            it("pins the timeline to the bottom when auto adjust is turned on", () => {
                dataView.metadata.objects = {
                    layout: { autoAdjust: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.rootElement.classList.contains("autoAdjustedLayout")).toBe(true);
            });

            it("applies manual paddings when auto adjust is turned off", () => {
                dataView.metadata.objects = {
                    layout: {
                        autoAdjust: false,
                        topPadding: 12,
                        bottomPadding: 24,
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const rootElement: HTMLElement = visualBuilder.rootElement;

                expect(rootElement.style["padding-top"]).toBe("12px");
                expect(rootElement.style["padding-bottom"]).toBe("24px");
            });

            it("accounts for manual paddings when auto sizing cells", () => {
                const compactVisualBuilder = new VisualBuilder(1000, 220);

                dataView.metadata.objects = {
                    layout: { autoAdjust: false },
                };
                compactVisualBuilder.updateFlushAllD3Transitions(dataView);

                const heightWithoutPadding: number = parseFloat(compactVisualBuilder.cellRects[0].getAttribute("height"));

                dataView.metadata.objects = {
                    layout: {
                        autoAdjust: false,
                        topPadding: 50,
                        bottomPadding: 50,
                    },
                };
                compactVisualBuilder.updateFlushAllD3Transitions(dataView);

                const heightWithPadding: number = parseFloat(compactVisualBuilder.cellRects[0].getAttribute("height"));

                expect(heightWithPadding).toBeLessThan(heightWithoutPadding);
            });

            it("ignores manual paddings when auto adjust is turned on", () => {
                dataView.metadata.objects = {
                    layout: {
                        autoAdjust: true,
                        topPadding: 12,
                        bottomPadding: 24,
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const rootElement: HTMLElement = visualBuilder.rootElement;

                expect(rootElement.style["padding-top"]).toBe("0px");
                expect(rootElement.style["padding-bottom"]).toBe("0px");
            });

            it("padding inputs are shown only when auto adjust is turned off", () => {
                dataView.metadata.objects = {
                    layout: { autoAdjust: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);
                visualBuilder.visualObject.getFormattingModel();

                expect(visualBuilder.visualObject.visualSettings.layout.topPadding.visible).toBe(false);
                expect(visualBuilder.visualObject.visualSettings.layout.bottomPadding.visible).toBe(false);

                (<any>(dataView.metadata.objects)).layout.autoAdjust = false;

                visualBuilder.updateFlushAllD3Transitions(dataView);
                visualBuilder.visualObject.getFormattingModel();

                expect(visualBuilder.visualObject.visualSettings.layout.topPadding.visible).toBe(true);
                expect(visualBuilder.visualObject.visualSettings.layout.bottomPadding.visible).toBe(true);
            });
        });

        describe("Period slicer position", () => {
            function getPeriodSlicerXOffset(): number {
                const transform: string = visualBuilder.periodSlicerGroup?.getAttribute("transform") || "";
                const parsedOffset: RegExpMatchArray | null = transform.match(/translate\(\s*([-\d.]+)/);

                return parsedOffset ? parseFloat(parsedOffset[1]) : NaN;
            }

            it("renders the period slicer in the header by default", () => {
                dataView.metadata.objects = {
                    granularity: { granularity: GranularityType.month },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.headerElement.querySelector("g.timelineSlicer")).not.toBeNull();
                expect(visualBuilder.footerElement.querySelector("g.timelineSlicer")).toBeNull();
                expect(visualBuilder.footerElement.getAttribute("height")).toBe("0");
            });

            it("moves the period slicer to the footer when position is at the bottom", () => {
                dataView.metadata.objects = {
                    granularity: { position: "bottomLeft" },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.footerElement.querySelector("g.timelineSlicer")).not.toBeNull();
                expect(visualBuilder.headerElement.querySelector("g.timelineSlicer")).toBeNull();
                expect(visualBuilder.footerElement.getAttribute("height")).not.toBe("0");
            });

            it("shrinks the header when the period slicer is moved to the footer", () => {
                dataView.metadata.objects = {
                    granularity: { position: "topLeft" },
                    rangeHeader: { show: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const headerHeightOnTop: string = visualBuilder.headerElement.getAttribute("height");

                (<any>(dataView.metadata.objects)).granularity.position = "bottomLeft";

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(parseFloat(visualBuilder.headerElement.getAttribute("height")))
                    .toBeLessThan(parseFloat(headerHeightOnTop));
            });

            it("uses the top-left position by default", () => {
                dataView.metadata.objects = {
                    granularity: { granularity: GranularityType.month },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const defaultOffset: number = getPeriodSlicerXOffset();

                dataView.metadata.objects = {
                    granularity: {
                        granularity: GranularityType.month,
                        position: "topLeft",
                    },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(getPeriodSlicerXOffset()).toBe(defaultOffset);
            });

            it("aligns the period slicer horizontally", () => {
                const offsets: number[] = ["topLeft", "topCenter", "topRight"].map((position: string) => {
                    dataView.metadata.objects = {
                        granularity: { position },
                    };

                    visualBuilder.updateFlushAllD3Transitions(dataView);

                    return getPeriodSlicerXOffset();
                });

                expect(offsets[0]).toBeLessThan(offsets[1]);
                expect(offsets[1]).toBeLessThan(offsets[2]);
            });

            it("places the range header on a separate row for a centered top slicer", () => {
                dataView.metadata.objects = {
                    granularity: { position: "topCenter" },
                    rangeHeader: { show: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const slicerBox: DOMRect = visualBuilder.periodSlicerGroup.getBBox();
                const slicerTransform: string = visualBuilder.periodSlicerGroup.getAttribute("transform");
                const parsedY: RegExpMatchArray | null = slicerTransform.match(/translate\([^,]+,\s*([-\d.]+)/);
                const slicerBottom: number = (parsedY ? parseFloat(parsedY[1]) : 0) + slicerBox.y + slicerBox.height;
                const rangeHeaderY: number = parseFloat(visualBuilder.getRangeHeader().getAttribute("y"));

                expect(rangeHeaderY).toBeGreaterThan(slicerBottom);
            });

            it("aligns the period slicer horizontally while it is placed at the bottom", () => {
                dataView.metadata.objects = {
                    granularity: { position: "bottomLeft" },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const leftOffset: number = getPeriodSlicerXOffset();

                dataView.metadata.objects = {
                    granularity: { position: "bottomCenter" },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.footerElement.querySelector("g.timelineSlicer")).not.toBeNull();
                expect(getPeriodSlicerXOffset()).toBeGreaterThan(leftOffset);
            });

            it("keeps the period slicer at the bottom while the layout is auto adjusted", () => {
                dataView.metadata.objects = {
                    granularity: { position: "bottomLeft" },
                    layout: { autoAdjust: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                const leftOffset: number = getPeriodSlicerXOffset();

                dataView.metadata.objects = {
                    granularity: { position: "bottomCenter" },
                    layout: { autoAdjust: true },
                };

                visualBuilder.updateFlushAllD3Transitions(dataView);

                expect(visualBuilder.rootElement.classList.contains("autoAdjustedLayout")).toBe(true);
                expect(visualBuilder.footerElement.querySelector("g.timelineSlicer")).not.toBeNull();
                expect(visualBuilder.cellRects.length).toBeGreaterThan(0);
                expect(getPeriodSlicerXOffset()).toBeGreaterThan(leftOffset);
            });
        });
    });
});

describe("Timeline - Granularity - 1 Jan (Regular Calendar)", () => {
    let calendar: Calendar;
    let granularities: IGranularity[];

    beforeEach(() => {
        calendar = createCalendar();

        granularities = [
            new YearGranularity(calendar, "en-US"),
            new QuarterGranularity(calendar, "en-US"),
            new WeekGranularity(calendar, "en-US"),
            new MonthGranularity(calendar, "en-US"),
            new DayGranularity(calendar, "en-US"),
        ];
    });

    describe("splitDate", () => {
        it("should return a correct year", () => {
            const date: Date = new Date(2015, 0, 1);

            granularities.forEach((granularity: IGranularity) => {
                const actualResult = granularity.splitDate(date);

                expect(actualResult[actualResult.length - 1]).toBe(2015);
            });
        });
    });

    describe("first week", () => {
        const year2010 = 2010;

        it("should return a first day of year", () => {
            const date = calendar.getDateOfFirstWeek(year2010);
            const firstDayOfWeek = date.getDate();
            const firstDayOfYear = calendar.getFirstDayOfYear();

            expect(firstDayOfWeek).toEqual(firstDayOfYear);
        });

        it("should return zero adjustment for a year", () => {
            const yearAdjustment = calendar.getFiscalYearAdjustment();
            expect(yearAdjustment).toEqual(0);
        });
    });
});

describe("Timeline - Granularity - 1 Apr (Fiscal Calendar)", () => {
    let calendar: Calendar;
    let granularities: IGranularity[];

    beforeEach(() => {
        calendar = createCalendar(3);

        granularities = [
            new YearGranularity(calendar, "en-US"),
            new QuarterGranularity(calendar, "en-US"),
            new WeekGranularity(calendar, "en-US"),
            new MonthGranularity(calendar, "en-US"),
            new DayGranularity(calendar, "en-US"),
        ];
    });

    describe("splitDate", () => {
        it("before the first fiscal year day and after 1st Jan", () => {
            const date: Date = new Date(2015, 1, 11);

            granularities.forEach((granularity: IGranularity) => {
                const actualResult = granularity.splitDate(date);

                expect(actualResult[actualResult.length - 1]).toBe(2015);
            });
        });

        it("before the first fiscal year day and before 1st Jan", () => {
            const date: Date = new Date(2014, 10, 15);

            granularities.forEach((granularity: IGranularity) => {
                const actualResult = granularity.splitDate(date);

                expect(actualResult[actualResult.length - 1]).toBe(2015);
            });
        });

        it("after the first fiscal year day and before 1st Jan", () => {
            const date: Date = new Date(2015, 3, 7);

            granularities.forEach((granularity: IGranularity) => {
                const actualResult = granularity.splitDate(date);

                expect(actualResult[actualResult.length - 1]).toBe(2016);
            });
        });

        it("after the first fiscal year day and after 1st Jan", () => {
            const date: Date = new Date(2016, 0, 7);

            granularities.forEach((granularity: IGranularity) => {
                const actualResult = granularity.splitDate(date);

                expect(actualResult[actualResult.length - 1]).toBe(2016);
            });
        });
    });

    describe("first week", () => {
        const year2010 = 2010;

        it("should return a first day of year", () => {
            const date = calendar.getDateOfFirstWeek(year2010);
            const firstDayOfWeek = date.getDate();
            const firstDayOfYear = calendar.getFirstDayOfYear();

            expect(firstDayOfWeek).toEqual(firstDayOfYear);
        });

        it("should return [1] adjustment for a year", () => {
            const yearAdjustment = calendar.getFiscalYearAdjustment();
            expect(yearAdjustment).toEqual(1);
        });
    });

    describe("weeks order", () => {
        it("order ascending", () => {
            const week1: number[] = calendar.determineWeek(new Date(2016, 3, 1));
            const week2: number[] = calendar.determineWeek(new Date(2016, 3, 8));

            expect(week1[0]).toEqual(1);
            expect(week2[0]).toEqual(2);
        });
    });
});

describe("Timeline - Granularity - ISO 8601 Week numbering", () => {
    let calendar: Calendar;

    beforeEach(() => {
        const calendarFormattingSettings: CalendarFormattingSettings = { treatAsEndOfFiscalYear: true };
        calendar = new CalendarISO8061(calendarFormattingSettings);
    });

    describe("ISO Calendar Methods", () => {
        it("first date of 1999 is January 4, 1999", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(1999);
            const expectedDate = new Date(1999, 0, 4);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2000 is January 3, 2000", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2000);
            const expectedDate = new Date(2000, 0, 3);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2001 is January 1, 2001", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2001);
            const expectedDate = new Date(2001, 0, 1);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2002 is December 31, 2001", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2002);
            const expectedDate = new Date(2001, 11, 31);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2003 is December 30, 2002", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2003);
            const expectedDate = new Date(2002, 11, 30);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2009 is December 29, 2008", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2009);
            const expectedDate = new Date(2008, 11, 29);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2017 is January 2, 2017", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2017);
            const expectedDate = new Date(2017, 0, 2);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2019 is December 31, 2018", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2019);
            const expectedDate = new Date(2018, 11, 31);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2020 is December 30, 2019", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2020);
            const expectedDate = new Date(2019, 11, 30);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("first date of 2021 is January 4, 2021", () => {
            const dateOfFirstWeek = calendar.getDateOfFirstWeek(2021);
            const expectedDate = new Date(2021, 0, 4);
            expect(dateOfFirstWeek).toEqual(expectedDate);
        });

        it("week of December 25, 2017 to Decamber 31 is 52", () => {
            let week = calendar.determineWeek(new Date(2017, 11, 25))[0];
            expect(week).toEqual(52);
            week = calendar.determineWeek(new Date(2017, 11, 31))[0];
            expect(week).toEqual(52);
        });

        it("week of May 1, 2017 to May 7, 2017 is 18", () => {
            let week = calendar.determineWeek(new Date(2017, 4, 1))[0];
            expect(week).toEqual(18);
            week = calendar.determineWeek(new Date(2017, 4, 7))[0];
            expect(week).toEqual(18);
        });

        it("week of December 28, 2020 to January 3, 2021 is 53", () => {
            let week = calendar.determineWeek(new Date(2020, 11, 28))[0];
            expect(week).toEqual(53);
            week = calendar.determineWeek(new Date(2021, 0, 3))[0];
            expect(week).toEqual(53);
        });

        it("week of January 4, 2021 to January 10, 2021 is 1", () => {
            let week = calendar.determineWeek(new Date(2021, 0, 4))[0];
            expect(week).toEqual(1);
            week = calendar.determineWeek(new Date(2021, 0, 10))[0];
            expect(week).toEqual(1);
        });

        it("first week and first full week must bethe same", () => {
            expect(calendar.getDateOfFirstWeek(2007)).toEqual(calendar.getDateOfFirstFullWeek(2007));
            expect(calendar.getDateOfFirstWeek(2019)).toEqual(calendar.getDateOfFirstFullWeek(2019));
            expect(calendar.getDateOfFirstWeek(2020)).toEqual(calendar.getDateOfFirstFullWeek(2020));
        });

        it("fiscal year adjustment is 0", () => {
            expect(calendar.getFiscalYearAdjustment()).toEqual(0);
        });

        it("a year must be determine without relation to week numbers", () => {
            expect(calendar.determineYear(new Date(2020, 11, 28))).toEqual(2020);
            expect(calendar.determineYear(new Date(2021, 0, 2))).toEqual(2021);
            expect(calendar.getYearPeriod(new Date(2021, 0, 2)).startDate).toEqual(new Date(2021, 0, 1));
            expect(calendar.getYearPeriod(new Date(2021, 0, 2)).endDate).toEqual(new Date(2022, 0, 1));
        });

        it("a quarter must be determine without relation to week numbers", () => {
            expect(calendar.getQuarterPeriod(new Date(2021, 0, 2)).startDate).toEqual(new Date(2021, 0, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 0, 2)).endDate).toEqual(new Date(2021, 3, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 3, 22)).startDate).toEqual(new Date(2021, 3, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 3, 22)).endDate).toEqual(new Date(2021, 6, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 7, 13)).startDate).toEqual(new Date(2021, 6, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 7, 13)).endDate).toEqual(new Date(2021, 9, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 10, 35)).startDate).toEqual(new Date(2021, 9, 1));
            expect(calendar.getQuarterPeriod(new Date(2021, 10, 35)).endDate).toEqual(new Date(2022, 0, 1));
        })

        it("a month must be determine without relation to week numbers", () => {
            expect(calendar.getMonthPeriod(new Date(2021, 0, 2)).startDate).toEqual(new Date(2021, 0, 1));
            expect(calendar.getMonthPeriod(new Date(2021, 0, 2)).endDate).toEqual(new Date(2021, 1, 1));
        })
    });
});


describe("Timeline - TimelineUtils", () => {
    describe("getIndexByPosition", () => {
        const indexes: number[] = [0, 1, 2, 3, 3.14, 4, 4.15, 5];
        const widthOfElement: number = 25;

        it("should return 0 when position is lower than 0", () => {
            const position: number = -99;

            const index: number = getIndexByPosition(position);

            expect(index).toBe(0);
        });

        it("should return max index when position is greater than widthOfElement * maxIndex", () => {
            const position: number = indexes[indexes.length - 1] * widthOfElement * 2;

            const index: number = getIndexByPosition(position);

            expect(index).toBe(indexes.length - 1);
        });

        it("should return 4 when position is between 3.14 and 4", () => {
            const position: number = 80;

            const index: number = getIndexByPosition(position);

            expect(index).toBe(4);
        });

        it("should return 1 when offset is 10 and position is between 1 and 2", () => {
            const position: number = 45;
            const offset: number = 10;

            const index: number = getIndexByPosition(position, offset);

            expect(index).toBe(1);
        });

        function getIndexByPosition(position: number, offset: number = 0): number {
            return Utils.GET_INDEX_BY_POSITION(
                indexes,
                widthOfElement,
                position,
                offset);
        }
    });

    describe("toStringDateWithoutTimezone", () => {
        it("should return null when a date is null", () => {
            checkStringWithoutTimezone(null, null);
        });

        it("should return a date in the string format without timezone", () => {
            const date: Date = new Date(2008, 1, 1, 23, 59, 59, 999);
            const expectedString: string = "2008-02-01T23:59:59.999Z";

            checkStringWithoutTimezone(date, expectedString);
        });

        function checkStringWithoutTimezone(date: Date | null, expectedString: string | null): void {
            const actualString: string | null = Utils.TO_STRING_DATE_WITHOUT_TIMEZONE(date);

            expect(actualString).toBe(expectedString);
        }
    });

    describe("parseDateWithoutTimezone", () => {
        it("should return null when a dateString is null", () => {
            const actualDate: Date | null = Utils.PARSE_DATE_WITHOUT_TIMEZONE(null);

            expect(actualDate).toBe(null);
        });

        it("should return a date without timezone", () => {
            const actualString: string = "2008-02-01T23:59:59.999Z";
            const expectedDate: Date = new Date(2008, 1, 1, 23, 59, 59, 999);

            const actualDate: Date | null = Utils.PARSE_DATE_WITHOUT_TIMEZONE(actualString);

            expect(actualDate).not.toBeNull();
            expect(actualDate!.getTime()).toBe(expectedDate.getTime());
        });
    });

    describe("convertToDaysFromMilliseconds", () => {
        it("should return amount of days", () => {
            const milliseconds: number = 432000000;

            const amountOfDays: number = Utils.CONVERT_TO_DAYS_FROM_MILLISECONDS(milliseconds);

            expect(amountOfDays).toBe(5);
        });
    });

    describe("getAmountOfDaysBetweenDates", () => {
        it("should return amout of days between dates when startDate < endDate", () => {
            const amountOfDays: number = 10;

            const startDate: Date = new Date(2016, 8, 0);
            const endDate: Date = new Date(2016, 8, amountOfDays);

            checkGetAmountOfDaysBetweenDates(
                startDate,
                endDate,
                amountOfDays,
            );
        });

        it("should return amout of days between dates when startDate > endDate", () => {
            const amountOfDays: number = 10;

            const startDate: Date = new Date(2016, 8, 0);
            const endDate: Date = new Date(2016, 8, amountOfDays);

            checkGetAmountOfDaysBetweenDates(
                endDate,
                startDate,
                amountOfDays,
            );
        });

        it("should 0 when dates are the same", () => {
            const startDate: Date = new Date(2016, 8, 0);

            checkGetAmountOfDaysBetweenDates(
                startDate,
                startDate,
                0,
            );
        });

        function checkGetAmountOfDaysBetweenDates(
            startDate: Date,
            endDate: Date,
            expectedAmountOfDays: number): void {

            let amountOfDays: number;

            amountOfDays = Utils.GET_NUMBER_OF_DAYS_BETWEEN_DATES(startDate, endDate);

            expect(amountOfDays).toBe(expectedAmountOfDays);
        }
    });

    describe("countWeeks", () => {
        it("should return ID of the week", () => {
            const startDate: Date = new Date(2016, 0, 3);
            const endDate: Date = new Date(2016, 7, 12);

            const idOfTheWeek: number = Utils.GET_NUMBER_OF_WEEKS_BETWEEN_DATES(startDate, endDate);

            expect(idOfTheWeek).toBe(32);
        });
    });

    describe("getTheLatestDayOfMonth", () => {
        it("January should have 31 days", () => {
            checkTheLatestDayOfMonth(0, 31);
        });

        it("February should have 31 days", () => {
            checkTheLatestDayOfMonth(1, 29);
        });

        it("March should have 31 days", () => {
            checkTheLatestDayOfMonth(2, 31);
        });

        it("April should have 31 days", () => {
            checkTheLatestDayOfMonth(3, 30);
        });

        it("May should have 31 days", () => {
            checkTheLatestDayOfMonth(4, 31);
        });

        it("June should have 31 days", () => {
            checkTheLatestDayOfMonth(5, 30);
        });

        it("July should have 31 days", () => {
            checkTheLatestDayOfMonth(6, 31);
        });

        it("August should have 31 days", () => {
            checkTheLatestDayOfMonth(7, 31);
        });

        it("September should have 31 days", () => {
            checkTheLatestDayOfMonth(8, 30);
        });

        it("October should have 31 days", () => {
            checkTheLatestDayOfMonth(9, 31);
        });

        it("November should have 31 days", () => {
            checkTheLatestDayOfMonth(10, 30);
        });

        it("December should have 31 days", () => {
            checkTheLatestDayOfMonth(11, 31);
        });

        function checkTheLatestDayOfMonth(monthId: number, expectedAmountOfDays: number): void {
            const actualAmountOfDays: number = Utils.GET_THE_LATEST_DAY_OF_MONTH(monthId);

            expect(actualAmountOfDays).toBe(expectedAmountOfDays);
        }
    });

    describe("areBoundsOfSelectionAndAvailableDatesTheSame", () => {
        let datePeriod: ITimelineDatePeriod[];
        let dates: Date[];

        beforeEach(() => {
            dates = [
                new Date(2008, 1, 1),
                new Date(2008, 1, 2),
                new Date(2008, 1, 3),
                new Date(2008, 1, 4),
            ];

            datePeriod = createDatePeriod(dates);
        });

        it("should return true when dates are the same", () => {
            checkDates(datePeriod, 0, 3, true);
        });

        it("should return false when dates aren't the same", () => {
            checkDates(datePeriod, 0, 0, false);
        });

        function checkDates(
            timelineDatePeriod: ITimelineDatePeriod[],
            selectionStartIndex: number,
            selectionEndIndex: number,
            expectedValue: boolean,
        ): void {

            const timelineData: ITimelineData = createTimelineData(
                timelineDatePeriod,
                selectionStartIndex,
                selectionEndIndex,
            );

            const actualValue: boolean = Utils.ARE_BOUNDS_OF_SELECTION_AND_AVAILABLE_DATES_THE_SAME(timelineData);

            expect(actualValue).toBe(expectedValue);
        }
    });

    describe("getDatePeriod", () => {
        it("should return { undefined, undefined } when values is undefined", () => {
            checkBoundsOfDates(undefined, undefined, undefined);
        });

        it("should return { undefined, undefined } when values is an empty array", () => {
            checkBoundsOfDates([], undefined, undefined);
        });

        it("should return the correct values when values are dates", () => {
            const minDate: Date = new Date(1969, 6, 20);
            const maxDate: Date = new Date(2016, 7, 17);

            const dates: Date[] = [
                maxDate,
                new Date(2015, 1, 1),
                new Date(2014, 8, 8),
                minDate,
                new Date(2010, 8, 8),
                new Date(2005, 8, 8),
            ];

            checkBoundsOfDates(dates, minDate, maxDate);
        });

        function checkBoundsOfDates(values: Date[] | undefined, startDate: any, endDate: any): void {
            const actualDatePeriod: ITimelineDatePeriodBase = Utils.GET_DATE_PERIOD(values);

            expect(getTime(actualDatePeriod.startDate)).toBe(getTime(startDate));
            expect(getTime(actualDatePeriod.endDate)).toBe(getTime(endDate));
        }
    });

    describe("getEndOfThePreviousDate", () => {
        it("should return the previous date", () => {
            const date: Date = new Date(2016, 9, 9);
            const expectedDay: number = 8;

            expect(Utils.GET_END_OF_THE_PREVIOUS_DATE(date).getDate()).toBe(expectedDay);
        });
    });

    describe("parseDate", () => {
        it("should return undefined", () => {
            checkParsedValue(undefined, undefined);
        });

        it("should return undefined when the value isn't a date", () => {
            checkParsedValue("Power BI", undefined);
        });

        it("should return a date when the value is date", () => {
            const date: Date = new Date(2016, 9, 19);

            checkParsedValue(date, date);
        });

        it("should return return a date when valueType is number", () => {
            const year: number = 2016;
            const expectedDate = new Date(year, 0);

            checkParsedValue(year, expectedDate);
        });

        it("should return return a date when valueType is string", () => {
            const currentDate: Date = new Date(2016, 10, 10);

            checkParsedValue(currentDate.toJSON(), currentDate);
        });

        function checkParsedValue(value: any, expectedValue?: Date): void {
            const actualValue: Date = Utils.PARSE_DATE(value);

            expect(getTime(actualValue)).toBe(getTime(expectedValue));
        }
    });

    describe("Capabilities tests", () => {
        it("all items having displayName should have displayNameKey property", () => {
            const capabilitiesJsonFile = require("../capabilities.json");

            const objectsChecker = (obj) => {
                for (const property of Object.keys(obj)) {
                    const value: any = obj[property];

                    if (value.displayName) {
                        expect(value.displayNameKey).toBeDefined();
                    }

                    if (typeof value === "object") {
                        objectsChecker(value);
                    }
                }
            };

            objectsChecker(capabilitiesJsonFile);
        });
    });

    function getTime(date?: Date): number | Date | undefined {
        return date && date.getTime
            ? date.getTime()
            : date;
    }
});

describe("Timeline - TimelineSettings", () => {
    describe("enumerationValidator", () => {
        it("should return the original value when the value is correct", () => {
            checkEnumeration(42, 0, 42);
        });

        it("should return the default value when the value is string", () => {
            checkEnumeration("Power BI", 42, 42);
        });

        it("should return the default value when the value is NaN", () => {
            checkEnumeration(NaN, 42, 42);
        });

        function checkEnumeration(value: any, defaultValue: any, expectedValue: any): void {
            const actualValue: number = value === null || isNaN(value)
                ? defaultValue
                : value;

            expect(actualValue).toBe(expectedValue);
        }
    });
});

describe("Accessibility", () => {
    let visualBuilder: VisualBuilder;
    let defaultDataViewBuilder: VisualData;
    let dataView: powerbiVisualsApi.DataView;

    beforeEach(() => {
        visualBuilder = new VisualBuilder(1000, 500);
        defaultDataViewBuilder = new VisualData();

        dataView = defaultDataViewBuilder.getDataView();
    });

    describe("High contrast mode", () => {
        const backgroundColor: string = "#000000";
        const foregroundColor: string = "#ffff00";

        beforeEach(() => {
            visualBuilder.visualHost.colorPalette.isHighContrast = true;

            visualBuilder.visualHost.colorPalette.background = { value: backgroundColor };
            visualBuilder.visualHost.colorPalette.foreground = { value: foregroundColor };
        });

        it("should use proper stroke color from color palette", (done) => {
            visualBuilder.updateRenderTimeout(dataView, () => {
                const layers: SVGRectElement[] = Array.from(visualBuilder.cellRects);

                expect(isColorAppliedToElements(layers, foregroundColor, "stroke"));

                done();
            });
        });

        function isColorAppliedToElements(
            elements: SVGRectElement[],
            color?: string,
            colorStyleName: string = "fill",
        ): boolean {
            return elements.some((element: SVGRectElement) => {
                const currentColor: string = getComputedStyle(element).getPropertyValue(colorStyleName);

                if (!currentColor || !color) {
                    return currentColor === color;
                }

                return areColorsEqual(currentColor, color);
            });
        }
    });
});

function createCalendar(
    month: number = 0,
    day: number = 1,
    week: number = 1,
    dayOfWeekSelectionOn: boolean = false,
    treatAsEndOfFiscalYear: boolean = true,
): Calendar {

    const calendarSettings: CalendarFormat = {
        day,
        month,
    };

    const weekDaySettings: WeekdayFormat = {
        day: week,
        daySelection: dayOfWeekSelectionOn,
    };

    return new Calendar(calendarSettings, weekDaySettings, { treatAsEndOfFiscalYear });
}

function createDatePeriod(dates: Date[]): ITimelineDatePeriod[] {
    return dates.map((date: Date, index: number) => {
        return {
            endDate: date,
            fraction: 0,
            identifierArray: [],
            index,
            startDate: date,
            week: [],
            year: 0,
        };
    });
}

function createTimelineData(
    datePeriod: ITimelineDatePeriod[],
    selectionStartIndex: number,
    selectionEndIndex: number): ITimelineData {

    const timelineGranularityMock: GranularityMock = new GranularityMock(datePeriod);

    return {
        currentGranularity: timelineGranularityMock,
        selectionEndIndex,
        selectionStartIndex,
    };
}
