import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { DaysOfWeekShort, OptionPrice, Price, PriceCondition, PriceMode, Product, ProductOption } from 'ts-altea-model'
import { TranslationService } from 'ng-common'
import { ArrayHelper, Translation } from 'ts-common'
import { th } from 'date-fns/locale';
import * as _ from "lodash";

@Component({
  selector: 'ngx-altea-product-price',
  templateUrl: './product-price.component.html',
  styleUrls: ['./product-price.component.scss'],
})
export class ProductPriceComponent implements OnInit, OnChanges {

  @Input() product: Product
  @Input() object?: Price

  daysOfWeekShort: Translation[] = []

  pricePcts = [...Array(101).keys()].map(i => { return { pct: i - 50, label: `${i - 50} %` } })

  newOptionPrice: OptionPrice  //= new OptionPrice()

  optionValues = []

  showAddOptionPanel = false

  conditionInEdit: PriceCondition = null
  newCondition = new PriceCondition()

  constructor(private translationSVc: TranslationService) {

    this.pricePcts = _.orderBy(this.pricePcts, ['pct'], ['desc'])
    this.setNewOptionPrice()
  }
  // "days-of-week-short"

  async ngOnInit() {

    const daysOfWeekShort = await this.translationSVc.translateEnum(DaysOfWeekShort, 'enums.days-of-week-short.', this.daysOfWeekShort, true)

    // make sure monday=1, ... saturday=6, sunday=0
    let value = 1
    daysOfWeekShort.forEach(day => day.value = value++ % 7)

    // console.error(this.object)

  }

  ngOnChanges(changes: SimpleChanges) {

    const objectChange = changes['object']

    if (!objectChange || objectChange.firstChange)
      return

    // The open draft belongs to the price that was on screen, not the one just selected.
    this.commitPendingCondition(objectChange.previousValue)
    this.newCondition = new PriceCondition()
    this.conditionInEdit = null
  }

  editCondition(condition: PriceCondition) {

    if (this.object?.cond?.includes(this.newCondition))
      this.newCondition = new PriceCondition()

    if (condition != this.conditionInEdit)
      this.conditionInEdit = condition
    else
      this.conditionInEdit = null
  }

  deleteCondition(condition: PriceCondition, idx: number) {

    if (ArrayHelper.IsEmpty(this.object.cond))
      return

    this.object.cond.splice(idx, 1)

  }

  addCondition(newCondition: PriceCondition) {

    if (newCondition && newCondition !== this.newCondition)
      this.newCondition = newCondition

    this.commitPendingCondition()
  }

  /** The form at the bottom edits `newCondition`, which is not on the price until it is added.
   *  Save (and switching to another price) must copy a filled-in draft onto `price.cond`. */
  commitPendingCondition(price: Price = this.object) {

    const draft = this.newCondition

    if (!price || !this.pendingConditionIsFilled(draft))
      return

    if (!Array.isArray(price.cond))
      price.cond = []

    this.normalizeConditionIds(draft)

    if (!price.cond.includes(draft))
      price.cond.push(draft)

    this.newCondition = new PriceCondition()
  }

  private pendingConditionIsFilled(condition: PriceCondition): boolean {

    if (!condition)
      return false

    const hasValue = condition.val !== null && condition.val !== undefined && `${condition.val}` !== ''
    const hasIds = Array.isArray(condition.ids) && condition.ids.length > 0

    return !!(condition.tp && (hasValue || hasIds))
  }

  /** Keep a filled-in draft on the price itself, so Opslaan persists it without a separate plus click. */
  attachDraft() {

    const draft = this.newCondition

    if (!this.object || !this.pendingConditionIsFilled(draft))
      return

    if (!Array.isArray(this.object.cond))
      this.object.cond = []

    this.normalizeConditionIds(draft)

    if (!this.object.cond.includes(draft))
      this.object.cond.push(draft)
  }

  private normalizeConditionIds(condition: PriceCondition) {

    if (!Array.isArray(condition?.ids))
      return

    const normalized = condition.ids
      .map(id => (id && typeof id === 'object') ? (id as any).id : id)
      .filter(id => typeof id === 'string' && id.length > 0)

    const unchanged = normalized.length === condition.ids.length
      && normalized.every((id, index) => id === condition.ids[index])

    if (!unchanged)
      condition.ids = normalized
  }


  toggleShowAddOptionPanel() {
    const newState = !this.showAddOptionPanel

    if (newState)
      this.setNewOptionPrice()


    this.showAddOptionPanel = newState

    console.log(this.newOptionPrice)
  }

  newOptionIsValid() {

    return (this.newOptionPrice && this.newOptionPrice.optionId)   // && this.newOptionPrice.value

  }

  setNewOptionPrice() {
    this.newOptionPrice = new OptionPrice()

    if (!this.product)
      return
    const firstOption = this.product.options[0]

    this.newOptionPrice.optionId = firstOption.id
    //this.newOptionPrice.name = firstOption.name

    this.optionChanged(firstOption)
    console.log(this.newOptionPrice)
  }

  changePriceMode(event) {

    console.warn(event)
    console.warn(this.object.mode)

    switch (this.object.mode) {
      case PriceMode.same:
        this.object.value = this.product.salesPrice
        break
      case PriceMode.abs:
        this.object.value = this.product.salesPrice
        break
      case PriceMode.pct:
        this.object.value = 0
        break

    }
  }

  optionChanged(productOption: ProductOption) {

    if (productOption)
      this.newOptionPrice.name = productOption.name
    else
      this.newOptionPrice.name = ''



    if (productOption.hasValues())
      this.optionValues = productOption.values.map(option => { return { id: option.id, name: option.name } })





    //console.warn(event)

  }

  changeHasOptions(event) {

    if (this.object.hasOptions) {

      if (this.product.hasOptions())
        this.newOptionPrice.optionId = this.product.options[0].id

    }
  }


  addOptionPrice() {

    if (!Array.isArray(this.object.options))
      this.object.options = []

    this.object.options.push(this.newOptionPrice)

    this.showAddOptionPanel = false


    this.setNewOptionPrice()


  }

  deleteOptionPrice(idx: number) {

    this.object.options.splice(idx, 1)

  }

}
