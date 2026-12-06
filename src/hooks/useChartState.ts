import { useState } from 'react'

export function useChartState() {
  const [chartType, setChartType] = useState('bar')
  const [chartXAxis, setChartXAxis] = useState('')
  const [chartYAxis, setChartYAxis] = useState('')
  const [chartGroup, setChartGroup] = useState('')

  return {
    chartType,
    setChartType,
    chartXAxis,
    setChartXAxis,
    chartYAxis,
    setChartYAxis,
    chartGroup,
    setChartGroup,
  }
}
